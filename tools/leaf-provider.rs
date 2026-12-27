//! Provider used by the isolated Qwen comparison. One owner per backend.
use super::{
    expert, linear, require_tensor, schedule::Schedule, threadpool::Execution, BackendError,
    TensorInput,
};
use std::{collections::BTreeMap, time::Instant};
#[path = "leaf-x86.rs"]
mod lane;
#[allow(dead_code, unused_attributes)]
#[path = "products/disclosed.rs"]
mod product;
use lane::{Kernel, View};
use product::{
    symbols::{Block, Operand},
    Choice, Coordinate, Demand, Economics, Grid, Savings,
};
include!("catalog.rs");
type Result<T> = std::result::Result<T, BackendError>;
const INVALID: BackendError = BackendError::InvalidTensor;
type Input = Vec<linear::GroupedQ8Block>;
type Geometry = (usize, usize, usize, usize, usize);
type Group = (usize, u64, usize, usize);
type Prepared = Box<[Block]>;
type Direct<'a> = dyn Fn(&mut expert::Run<'_>, u64, &[usize], &mut [f32]) -> Result<()> + Sync + 'a;
struct Resident {
    leaf: Prepared,
    demand: Demand,
}
// Construct and consume one verified leaf in the same worker pass.
// No partially written grant escapes a failed job or enters the cache.
fn publish(
    team: &Execution,
    kernel: Kernel,
    key: Coordinate,
    bytes: &[u8],
    inputs: &[&[Operand]],
    out: &mut [f32],
) -> Result<Prepared> {
    key.encoded(bytes).ok_or(INVALID)?;
    let blocks = inputs.first().ok_or(INVALID)?.len();
    let rows = out.len() / inputs.len();
    require_tensor(
        rows > 0
            && rows.checked_mul(blocks) == Some(key.blocks())
            && out.len().is_multiple_of(inputs.len()),
    )?;
    let mut grant = Vec::new();
    grant.try_reserve_exact(key.blocks())?;
    grant.resize(key.blocks(), Block::EMPTY);
    let grain = rows.div_ceil(team.threads);
    let mut slices: Vec<_> = out
        .chunks_mut(grain * inputs.len())
        .zip(grant.chunks_mut(grain * blocks))
        .zip(bytes.chunks(grain * blocks * key.grid().bytes()))
        .collect();
    team.fill(&mut slices, |_, piece| {
        for ((result, dst), src) in piece {
            kernel.publish(src, dst, inputs, result).ok_or(INVALID)?;
        }
        Ok(())
    })?;
    Ok(grant.into_boxed_slice())
}
struct Route {
    inputs: Vec<Vec<Operand>>,
    grid: Grid,
    groups: Vec<Group>,
    slots: Vec<usize>,
    // Projection-independent, disjoint row intervals in schedule order.
    pieces: Vec<(usize, usize, usize)>,
    height: usize,
    workers: usize,
}
impl Route {
    fn matches(
        &self,
        grid: Grid,
        s: &Schedule,
        inputs: &[&Input],
        height: usize,
        workers: usize,
    ) -> bool {
        self.grid.bytes() == grid.bytes()
            && self.height == height
            && self.workers == workers
            && self.groups == s.groups
            && self.slots == s.distinct
            && self.inputs.len() == inputs.len()
            && self.inputs.iter().zip(inputs).all(|(v, x)| {
                v.len() == x.len() && v.iter().zip(*x).all(|(o, b)| o.matches(&b.codes))
            })
    }
    fn resolve(
        grid: Grid,
        s: &Schedule,
        inputs: &[&Input],
        height: usize,
        workers: usize,
    ) -> Result<Self> {
        let mut plans = Vec::with_capacity(inputs.len());
        for x in inputs {
            let items = x
                .iter()
                .map(|a| Operand::new(&a.codes, a.scale).ok_or(INVALID))
                .collect::<Result<Vec<_>>>()?;
            plans.push(items);
        }
        require_tensor(s.distinct.iter().all(|&i| i < plans.len()))?;
        let mut pieces = Vec::new();
        let grain = (s.distinct.len() * height)
            .div_ceil(workers)
            .div_ceil(workers);
        let mut pos = 0;
        for (g, &(at, _, slot, width)) in s.groups.iter().enumerate() {
            require_tensor(at == pos && width > 0 && slot + width <= s.distinct.len())?;
            let step = grain.div_ceil(width);
            for start in (0..height).step_by(step) {
                let count = (height - start).min(step) * width;
                pieces.push((g, start, count));
                pos += count;
            }
        }
        require_tensor(pos == s.distinct.len() * height)?;
        Ok(Self {
            inputs: plans,
            grid,
            groups: s.groups.clone(),
            slots: s.distinct.clone(),
            pieces,
            height,
            workers,
        })
    }
    fn bytes(&self) -> usize {
        self.inputs
            .iter()
            .map(|p| p.capacity() * size_of::<Operand>())
            .sum::<usize>()
            + self.inputs.capacity() * size_of::<Vec<Operand>>()
            + self.groups.capacity() * size_of::<Group>()
            + self.slots.capacity() * size_of::<usize>()
            + self.pieces.capacity() * size_of::<(usize, usize, usize)>()
    }
    fn active(&self, g: usize) -> &[usize] {
        let (_, _, start, n) = self.groups[g];
        &self.slots[start..start + n]
    }
    fn operands(&self) -> Vec<&[Operand]> {
        self.slots
            .iter()
            .map(|&i| self.inputs[i].as_slice())
            .collect()
    }
}
#[derive(Default)]
pub(super) struct Provider {
    route: Option<Route>,
    cache: BTreeMap<Coordinate, Resident>,
    history: BTreeMap<Coordinate, Savings>,
    quotes: BTreeMap<Geometry, Economics>,
    grant: Option<usize>,
    live: usize,
    peak: usize,
    clock: u64,
    projections: u64,
    prompt: u64,
    plans: u64,
    reuses: u64,
    hits: u64,
    builds: u64,
    retired: u64,
    direct: u64,
    indexed: u64,
    built_inputs: u64,
    borrowed_inputs: u64,
    encoded: u64,
    quote_bytes: u64,
    quote_ns: u128,
    preparation: u128,
    elapsed: u128,
    prompt_ns: u128,
}
impl Provider {
    pub(super) fn end_graph(&mut self) {
        self.route = None;
        if let Some(grant) = self.grant {
            eprintln!(concat!("PRISM_COST {{","\"projections\":{},\"promptProjections\":{},\"references\":{},",
                "\"plans\":{},\"plansReused\":{},\"hits\":{},\"prepared\":{},\"retired\":{},",
                "\"direct\":{},\"indexed\":{},\"operands\":{},\"operandsReused\":{},\"encodedBytes\":{},",
                "\"quotes\":{},\"quoteBytes\":{},\"quoteNs\":{},\"publicationWallNs\":{},",
                "\"wallNs\":{},\"promptNs\":{},\"grantBytes\":{},\"peakPayloadBytes\":{}}}"),
                self.projections,self.prompt,self.clock,self.plans,self.reuses,self.hits,self.builds,self.retired,
                self.direct,self.indexed,self.built_inputs,self.borrowed_inputs,self.encoded,self.quotes.len(),self.quote_bytes,
                self.quote_ns,self.preparation,self.elapsed,self.prompt_ns,grant,self.peak);
        }
    }
    pub(super) fn apply(
        &mut self,
        team: &Execution,
        name: &[u8],
        weights: &TensorInput,
        s: &Schedule,
        x: &[&Input],
        height: usize,
        out: &mut [f32],
        direct: impl Fn(&mut expert::Run<'_>, u64, &[usize], &mut [f32]) -> Result<()> + Sync,
    ) -> Result<()> {
        let start = Instant::now();
        let (stride, ids) = catalog(name).ok_or(INVALID)?;
        let grid = [Grid::Explicit, Grid::Indexed]
            .into_iter()
            .find(|g| g.bytes() == weights.block_bytes)
            .ok_or(INVALID)?;
        let blocks = x.first().ok_or(INVALID)?.len();
        require_tensor(
            blocks > 0
                && x.iter().all(|a| a.len() == blocks)
                && weights.block_lanes == product::LANES
                && s.stride as usize == blocks * grid.bytes()
                && stride == weights.nb[2]
                && stride == height * s.stride as usize
                && out.len() == s.distinct.len() * height,
        )?;
        let grant = match self.grant {
            Some(n) => n,
            None => {
                let n = std::env::var("TRIAL_GRANT_BYTES")
                    .map_err(|_| INVALID)?
                    .parse()
                    .map_err(|_| INVALID)?;
                self.grant = Some(n);
                n
            }
        };
        let route = match self.route.take() {
            Some(mut r) if r.matches(grid, s, x, height, team.threads) => {
                self.reuses += 1;
                // Integer coordinates do not depend on scales. Rebind only
                // the scale inputs to the already ordered reductions.
                self.borrowed_inputs += x.len() as u64;
                for (p, v) in r.inputs.iter_mut().zip(x) {
                    for (operand, b) in p.iter_mut().zip(*v) {
                        require_tensor(b.scale.is_finite())?;
                        operand.scale = b.scale;
                    }
                }
                r
            }
            previous => {
                drop(previous);
                self.plans += 1;
                self.built_inputs += x.len() as u64;
                Route::resolve(grid, s, x, height, team.threads)?
            }
        };
        let mark = self.clock;
        let mut keys = Vec::new();
        for &(_, base, _, _) in &s.groups {
            let offset = usize::try_from(base).map_err(BackendError::overflow)?;
            require_tensor(offset % stride == 0)?;
            let id = *ids.get(offset / stride).ok_or(INVALID)?;
            let key = Coordinate::new(id, grid, blocks, height).ok_or(INVALID)?;
            if let Some(v) = self.cache.get_mut(&key) {
                v.demand.touch(mark).ok_or(INVALID)?;
            }
            keys.push(key);
        }
        let size = keys.first().ok_or(INVALID)?.bytes();
        let operands = route.operands();
        let kernel = Kernel::admit(grid);
        let scratch = route.bytes() + operands.capacity() * size_of::<&[Operand]>();

        if !self.retire(scratch, grant, mark)? {
            return Err(BackendError::Allocation);
        }
        self.peak = self.peak.max(self.live + scratch);
        // One calibration per exact contraction geometry, using the full
        // projection and its actual slot fanout. Never price a single row
        // and extrapolate. The comparison scratch is returned immediately.
        let mut choices = Vec::new();
        let mut resolved = Vec::new();
        for (g, &key) in keys.iter().enumerate() {
            let (_, base, _, width) = s.groups[g];
            let geometry = (grid.bytes(), blocks, height, width, team.threads);
            let mut measured = None;
            if let Some(kernel) = kernel {
                let trial = scratch + size + width * height * size_of::<f32>();
                if !self.quotes.contains_key(&geometry) && self.live + trial <= grant {
                    self.peak = self.peak.max(self.live + trial);
                    let t = Instant::now();
                    let (at, _, slot, n) = route.groups[g];
                    let (price, leaf) = calibrate(
                        team,
                        kernel,
                        &operands[slot..slot + n],
                        &route,
                        g,
                        key,
                        weights.region(base, stride)?,
                        s.stride,
                        &direct,
                        &mut out[at..at + height * width],
                    )?;
                    self.quote_ns += t.elapsed().as_nanos();
                    self.quote_bytes += stride as u64;
                    measured = Some((leaf, price.construction));
                    self.quotes.insert(geometry, price);
                }
            }
            resolved.push(measured.is_some());
            self.clock += 1;
            let mut choice = Choice::Direct;
            if let Some(&price) = self.quotes.get(&geometry) {
                // The activation view is already resolved for the route.
                // No additional dictionary publication is required.
                let resident = self.cache.contains_key(&key);
                let horizon = grant.saturating_sub(scratch) / size;
                choice = self
                    .history
                    .entry(key)
                    .or_default()
                    .resolve(price, 0, resident, self.clock, horizon as u64)
                    .ok_or(INVALID)?;
                if choice == Choice::Prepare && !self.retire(scratch + size, grant, mark)? {
                    choice = if price.indexed < price.direct {
                        Choice::Indexed
                    } else {
                        Choice::Direct
                    };
                }
            }
            match choice {
                Choice::Direct => self.direct += 1,
                Choice::Indexed => self.indexed += 1,
                Choice::Borrow => self.hits += 1,
                Choice::Prepare => {
                    let (leaf, ns) = match measured {
                        Some(pair) => pair,
                        None => {
                            let t = Instant::now();
                            let (at, _, slot, n) = s.groups[g];
                            let leaf = publish(
                                team,
                                kernel.ok_or(INVALID)?,
                                key,
                                weights.region(base, stride)?,
                                &operands[slot..slot + n],
                                &mut out[at..at + n * height],
                            )?;
                            resolved[g] = true;
                            self.encoded += stride as u64;
                            let ns = t.elapsed().as_nanos();
                            self.preparation += ns;
                            let prepared = self.quotes.get(&geometry).ok_or(INVALID)?.prepared;
                            (leaf, ns.saturating_sub(prepared))
                        }
                    };
                    let preparation = u64::try_from(ns).map_err(BackendError::overflow)?;
                    self.cache.insert(
                        key,
                        Resident {
                            leaf,
                            demand: Demand {
                                preparation,
                                transport: 0,
                                last: mark,
                                interval: None,
                                next: None,
                            },
                        },
                    );
                    self.live += size;
                    self.builds += 1;
                }
            }
            self.peak = self.peak.max(self.live + scratch);
            if !resolved[g] && choice != Choice::Borrow {
                self.encoded += stride as u64;
            }
            choices.push(choice);
        }
        let mut views = Vec::new();
        for (i, k) in keys.into_iter().enumerate() {
            if resolved[i] {
                views.push(None);
                continue;
            }
            views.push(match choices[i] {
                Choice::Direct => None,
                Choice::Indexed => Some(View::Encoded(weights.region(s.groups[i].1, stride)?)),
                _ => Some(View::Resident(&self.cache.get(&k).ok_or(INVALID)?.leaf)),
            });
        }
        let mut jobs = Vec::with_capacity(route.pieces.len());
        let mut rest = out;
        for &(g, first, n) in &route.pieces {
            let (chunk, next) = rest.split_at_mut_checked(n).ok_or(INVALID)?;
            if !resolved[g] {
                jobs.push((g, first, chunk));
            }
            rest = next;
        }
        require_tensor(rest.is_empty())?;
        if !jobs.is_empty() {
            let mut workers = vec![(); team.threads.min(jobs.len())];
            let next = super::tickets(&mut jobs);
            team.fill(&mut workers, |_, _| {
                let mut run = expert::Run::new(&team.owner.costs, team.threads, s.stride, true);
                while let Some((_, (g, first, dst))) = next() {
                    if let Some(view) = views[*g] {
                        let (_, _, slot, width) = route.groups[*g];
                        kernel
                            .ok_or(INVALID)?
                            .fold(view, &operands[slot..slot + width], *first, dst)
                            .ok_or(INVALID)?;
                    } else {
                        let (_, base, _, width) = route.groups[*g];
                        for (j, row) in dst.chunks_exact_mut(width).enumerate() {
                            direct(
                                &mut run,
                                base + ((*first + j) as u64) * s.stride,
                                route.active(*g),
                                row,
                            )?;
                        }
                    }
                }
                Ok(())
            })?;
        }
        self.route = Some(route);
        let elapsed = start.elapsed().as_nanos();
        if x.len() > 1 {
            self.prompt += 1;
            self.prompt_ns += elapsed;
        }
        self.projections += 1;
        self.elapsed += elapsed;
        Ok(())
    }
    fn retire(&mut self, required: usize, grant: usize, mark: u64) -> Result<bool> {
        if self.live + required <= grant {
            return Ok(true);
        }
        let mut victims: Vec<_> = self
            .cache
            .iter()
            .filter(|(_, v)| v.demand.last != mark)
            .map(|(&k, v)| (k, v.demand))
            .collect();
        let available = victims.iter().map(|(k, _)| k.bytes()).sum::<usize>();
        if self.live + required > grant + available {
            return Ok(false);
        }
        victims.sort_unstable_by(|(_, a), (_, b)| {
            a.compare(*b, mark).expect("monotone provider clock")
        });
        for (k, _) in victims {
            if self.live + required <= grant {
                break;
            }
            self.cache.remove(&k);
            self.retired += 1;
            self.live -= k.bytes();
        }
        Ok(true)
    }
}

fn calibrate(
    team: &Execution,
    kernel: Kernel,
    inputs: &[&[Operand]],
    route: &Route,
    g: usize,
    key: Coordinate,
    bytes: &[u8],
    stride: u64,
    direct: &Direct<'_>,
    reference: &mut [f32],
) -> Result<(Economics, Prepared)> {
    let (_, base, _, width) = route.groups[g];
    let encoded = View::Encoded(bytes);
    let mut candidate = vec![0f32; reference.len()];
    let measure = |view: Option<View<'_>>, dst: &mut [f32]| -> Result<u128> {
        let t = Instant::now();
        team.fill_rows(dst, width, |at, out| {
            let first = at / width;
            if let Some(v) = view {
                kernel.fold(v, inputs, first, out).ok_or(INVALID)
            } else {
                let mut run = expert::Run::new(&team.owner.costs, team.threads, stride, true);
                for (j, row) in out.chunks_exact_mut(width).enumerate() {
                    direct(
                        &mut run,
                        base + ((first + j) as u64) * stride,
                        route.active(g),
                        row,
                    )?;
                }
                Ok(())
            }
        })?;
        Ok(t.elapsed().as_nanos())
    };
    let mut raw = measure(None, reference)?;
    let t = Instant::now();
    let leaf = publish(team, kernel, key, bytes, inputs, &mut candidate)?;
    let fused = t.elapsed().as_nanos();
    require_tensor(
        candidate
            .iter()
            .zip(reference.iter())
            .all(|(a, b)| a.to_bits() == b.to_bits()),
    )?;
    let mut indexed = 0;
    let mut prepared = 0;
    // Balance the two lookup orders and require the exact same f32 words.
    for (view, total) in [
        (encoded, &mut indexed),
        (View::Resident(&leaf), &mut prepared),
    ] {
        *total += measure(Some(view), &mut candidate)?;
        require_tensor(
            candidate
                .iter()
                .zip(reference.iter())
                .all(|(a, b)| a.to_bits() == b.to_bits()),
        )?;
    }
    prepared += measure(Some(View::Resident(&leaf)), &mut candidate)?;
    indexed += measure(Some(encoded), &mut candidate)?;
    raw += measure(None, reference)?;
    Ok((
        Economics {
            direct: raw / 2,
            indexed: indexed / 2,
            prepared: prepared / 2,
            // Price only the increment over using an already resident leaf.
            construction: fused.saturating_sub(prepared / 2),
        },
        leaf,
    ))
}
