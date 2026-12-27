//! Provider used by the isolated Qwen comparison. One owner per backend.
use super::{
    expert, linear, require_tensor, schedule::Schedule, threadpool::Execution, BackendError,
    TensorInput,
};
use std::{collections::BTreeMap, time::Instant};
#[allow(dead_code, unused_attributes)]
#[path = "products/disclosed.rs"]
mod product;
use product::{
    Activation, Choice, Columns, Coordinate, Demand, Economics, Grid, IndexBlock, Leaf, Projection,
    Savings, Visit,
};
include!("catalog.rs");
type Result<T> = std::result::Result<T, BackendError>;
const INVALID: BackendError = BackendError::InvalidTensor;
type Input = Vec<linear::GroupedQ8Block>;
type Plan = Columns<Box<[Visit]>>;
type Geometry = (usize, usize, usize, usize, usize);
type Group = (usize, u64, usize, usize);
type Prepared = Leaf<Box<[IndexBlock]>>;
type Direct<'a> = dyn Fn(&mut expert::Run<'_>, u64, &[usize], &mut [f32]) -> Result<()> + Sync + 'a;
struct Resident {
    leaf: Prepared,
    demand: Demand,
}
fn prepare(key: Coordinate, bytes: &[u8]) -> Result<Prepared> {
    let mut grant = Vec::new();
    grant.try_reserve_exact(key.blocks())?;
    grant.resize(key.blocks(), IndexBlock::empty());
    key.prepare(bytes, grant.into_boxed_slice()).ok_or(INVALID)
}
struct InputPlan {
    columns: Plan,
    scales: Vec<f32>,
    products: Vec<i16>,
    consumers: usize,
    publication: Option<u128>,
}
fn borrow(x: &Input) -> Vec<Activation<'_>> {
    x.iter()
        .map(|v| Activation {
            codes: &v.codes,
            scale: v.scale,
        })
        .collect()
}
impl InputPlan {
    fn bytes(&self) -> usize {
        self.columns.metadata()
            + self.scales.capacity() * size_of::<f32>()
            + self.products.capacity() * size_of::<i16>()
    }
    fn product_bytes(&self) -> Result<usize> {
        self.columns
            .slots()
            .and_then(|n| n.checked_mul(size_of::<i16>()))
            .ok_or(BackendError::Overflow)
    }
    fn publish(&mut self, team: &Execution) -> Result<()> {
        let t = Instant::now();
        let slots = self.columns.slots().ok_or(INVALID)?;
        self.products.try_reserve_exact(slots)?;
        self.products.resize(slots, 0);
        team.fill_rows(&mut self.products, self.columns.width(), |at, out| {
            self.columns.publish(at, out).ok_or(INVALID)
        })?;
        self.publication = Some(t.elapsed().as_nanos());
        Ok(())
    }
}
struct Route {
    inputs: Vec<InputPlan>,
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
        self.height == height
            && self.workers == workers
            && self.groups == s.groups
            && self.slots == s.distinct
            && self.inputs.len() == inputs.len()
            && self
                .inputs
                .iter()
                .zip(inputs)
                .all(|(v, x)| v.columns.matches(grid, &borrow(x)))
    }
    fn resolve(
        grid: Grid,
        s: &Schedule,
        inputs: &[&Input],
        height: usize,
        workers: usize,
    ) -> Result<Self> {
        let mut plans = Vec::new();
        for x in inputs {
            let entries = Plan::entries(x.len()).ok_or(INVALID)?;
            let events = vec![Visit::default(); entries].into_boxed_slice();
            let columns = Plan::plan(grid, &borrow(x), events).ok_or(INVALID)?;
            plans.push(InputPlan {
                columns,
                scales: x.iter().map(|b| b.scale).collect(),
                products: Vec::new(),
                consumers: 0,
                publication: None,
            });
        }
        for &i in &s.distinct {
            plans.get_mut(i).ok_or(INVALID)?.consumers += 1;
        }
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
            groups: s.groups.clone(),
            slots: s.distinct.clone(),
            pieces,
            height,
            workers,
        })
    }
    fn bytes(&self) -> usize {
        self.inputs.iter().map(InputPlan::bytes).sum::<usize>()
            + self.inputs.capacity() * size_of::<InputPlan>()
            + self.groups.capacity() * size_of::<Group>()
            + self.slots.capacity() * size_of::<usize>()
            + self.pieces.capacity() * size_of::<(usize, usize, usize)>()
    }
    fn active(&self, g: usize) -> &[usize] {
        let (_, _, start, n) = self.groups[g];
        &self.slots[start..start + n]
    }
    fn fold(&self, g: usize, view: Projection<'_>, start: usize, out: &mut [f32]) -> Result<()> {
        let active = self.active(g);
        for (col, &i) in active.iter().enumerate() {
            let p = &self.inputs[i];
            p.columns
                .fold_column(&p.products, view, &p.scales, start, out, active.len(), col)
                .ok_or(INVALID)?;
        }
        Ok(())
    }
}
#[derive(Clone, Copy)]
struct Price {
    costs: Economics,
    publication: u128,
}
#[derive(Default)]
pub(super) struct Provider {
    route: Option<Route>,
    cache: BTreeMap<Coordinate, Resident>,
    history: BTreeMap<Coordinate, Savings>,
    quotes: BTreeMap<Geometry, Price>,
    baseline: BTreeMap<Geometry, u128>,
    publication: BTreeMap<(usize, usize, usize), u128>,
    pruned: u64,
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
    published: u64,
    shared: u64,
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
                "\"direct\":{},\"indexed\":{},\"published\":{},\"columnsReused\":{},\"encodedBytes\":{},",
                "\"quotes\":{},\"baselines\":{},\"pruned\":{},\"quoteBytes\":{},\"quoteNs\":{},\"preparationWorkerNs\":{},",
                "\"wallNs\":{},\"promptNs\":{},\"grantBytes\":{},\"peakPayloadBytes\":{}}}"),
                self.projections,self.prompt,self.clock,self.plans,self.reuses,self.hits,self.builds,self.retired,
                self.direct,self.indexed,self.published,self.shared,self.encoded,self.quotes.len(),self.baseline.len(),self.pruned,self.quote_bytes,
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
        let mut route = match self.route.take() {
            Some(mut r) if r.matches(grid, s, x, height, team.threads) => {
                self.reuses += 1;
                // Integer coordinates do not depend on scales. Rebind only
                // the scale inputs to the already ordered reductions.
                for (p, v) in r.inputs.iter_mut().zip(x) {
                    for (scale, b) in p.scales.iter_mut().zip(*v) {
                        *scale = b.scale;
                    }
                }
                r
            }
            previous => {
                drop(previous);
                self.plans += 1;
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
        let mut scratch = route.bytes();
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
            let mut finished = false;
            if !self.quotes.contains_key(&geometry) {
                let domain = (grid.bytes(), blocks, team.threads);
                let mut timed = None;
                let at = s.groups[g].0;
                let reference = &mut out[at..at + height * width];
                if !self.baseline.contains_key(&geometry) {
                    // Obtain the reference by doing useful work. New fanouts
                    // never require a speculative weight or full product table.
                    let t = Instant::now();
                    team.fill_rows(reference, width, |at, rows| {
                        let mut run =
                            expert::Run::new(&team.owner.costs, team.threads, s.stride, true);
                        for (j, row) in rows.chunks_exact_mut(width).enumerate() {
                            direct(
                                &mut run,
                                base + ((at / width + j) as u64) * s.stride,
                                route.active(g),
                                row,
                            )?;
                        }
                        Ok(())
                    })?;
                    let ns = t.elapsed().as_nanos();
                    self.baseline.insert(geometry, ns);
                    timed = Some(ns);
                    finished = true;
                    self.encoded += stride as u64;
                }
                // Measure publication once for this actual grid and input
                // width. Bound the missing work before timing either lookup.
                if !self.publication.contains_key(&domain) {
                    if let Some(&i) = route
                        .active(g)
                        .iter()
                        .find(|&&i| route.inputs[i].products.is_empty())
                    {
                        let p = &mut route.inputs[i];
                        let bytes = p.product_bytes()?;
                        if self.live + scratch + bytes <= grant {
                            p.publish(team)?;
                            let ns = p.publication.ok_or(INVALID)?;
                            self.publication.insert(domain, ns);
                            self.published += 1;
                            self.quote_ns += ns;
                            scratch += bytes;
                            self.peak = self.peak.max(scratch + self.live);
                        }
                    }
                }
                let publication = self.publication.get(&domain).copied();
                let lookup = publication.map(|ns| {
                    route
                        .active(g)
                        .iter()
                        .filter(|&&i| route.inputs[i].products.is_empty())
                        .map(|&i| ns.div_ceil(route.inputs[i].consumers as u128))
                        .sum::<u128>()
                });
                let viable = lookup.is_some_and(|v| v < self.baseline[&geometry]);
                if !viable {
                    self.pruned += 1;
                }
                let missing = route
                    .active(g)
                    .iter()
                    .filter(|&&i| route.inputs[i].products.is_empty())
                    .try_fold(0usize, |n, &i| {
                        n.checked_add(route.inputs[i].product_bytes()?)
                            .ok_or(BackendError::Overflow)
                    })?;
                let trial = scratch + missing + size + width * height * size_of::<f32>();
                if viable && self.live + trial <= grant {
                    let t = Instant::now();
                    let before = route
                        .inputs
                        .iter()
                        .filter(|v| v.publication.is_some())
                        .count();
                    self.peak = self.peak.max(self.live + trial);
                    let (price, leaf) = calibrate(
                        team,
                        &mut route,
                        g,
                        key,
                        weights.region(base, stride)?,
                        s.stride,
                        &direct,
                        reference,
                        timed,
                    )?;
                    finished = true;
                    self.publication.insert(domain, price.publication);
                    measured = Some((leaf, price.costs.construction));
                    self.published += (route
                        .inputs
                        .iter()
                        .filter(|v| v.publication.is_some())
                        .count()
                        - before) as u64;
                    scratch = route.bytes();
                    self.quote_ns += t.elapsed().as_nanos();
                    self.quote_bytes += stride as u64;
                    self.quotes.insert(geometry, price);
                }
            }
            resolved.push(finished);
            self.clock += 1;
            let mut choice = Choice::Direct;
            if let Some(price) = self.quotes.get(&geometry) {
                let lookup = route
                    .active(g)
                    .iter()
                    .filter(|&&i| route.inputs[i].products.is_empty())
                    .map(|&i| {
                        price
                            .publication
                            .div_ceil(route.inputs[i].consumers as u128)
                    })
                    .sum();
                let resident = self.cache.contains_key(&key);
                let horizon = grant.saturating_sub(scratch) / size;
                choice = self
                    .history
                    .entry(key)
                    .or_default()
                    .resolve(price.costs, lookup, resident, self.clock, horizon as u64)
                    .ok_or(INVALID)?;
                if choice != Choice::Direct {
                    let remaining = route
                        .active(g)
                        .iter()
                        .filter(|&&i| route.inputs[i].products.is_empty())
                        .try_fold(0usize, |n, &i| {
                            n.checked_add(route.inputs[i].product_bytes()?)
                                .ok_or(BackendError::Overflow)
                        })?;
                    let required =
                        scratch + remaining + if choice == Choice::Prepare { size } else { 0 };
                    if !self.retire(required, grant, mark)? {
                        choice = Choice::Direct;
                    }
                }
            }
            if choice != Choice::Direct {
                for j in 0..width {
                    let i = route.active(g)[j];
                    let p = &mut route.inputs[i];
                    if p.products.is_empty() {
                        p.publish(team)?;
                        scratch += p.product_bytes()?;
                        self.published += 1;
                    } else {
                        self.shared += 1;
                    }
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
                            let leaf = prepare(key, weights.region(base, stride)?)?;
                            let ns = t.elapsed().as_nanos();
                            self.preparation += ns;
                            (leaf, ns)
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
                Choice::Indexed => Some(
                    k.encoded(weights.region(s.groups[i].1, stride)?)
                        .ok_or(INVALID)?,
                ),
                _ => Some(self.cache.get(&k).ok_or(INVALID)?.leaf.view()),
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
                        route.fold(*g, view, *first, dst)?;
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
    route: &mut Route,
    g: usize,
    key: Coordinate,
    bytes: &[u8],
    stride: u64,
    direct: &Direct<'_>,
    reference: &mut [f32],
    timed: Option<u128>,
) -> Result<(Price, Prepared)> {
    let (_, base, _, width) = route.groups[g];
    let mut time = 0;
    let mut count = 0;
    for col in 0..width {
        let index = route.active(g)[col];
        let p = &mut route.inputs[index];
        if p.products.is_empty() {
            let t = Instant::now();
            p.publish(team)?;
            time += t.elapsed().as_nanos();
            count += 1;
        }
    }
    let publication = if count == 0 {
        route
            .inputs
            .iter()
            .find_map(|v| v.publication)
            .ok_or(INVALID)?
    } else {
        time / count
    };
    let t = Instant::now();
    let leaf = prepare(key, bytes)?;
    let construction = t.elapsed().as_nanos();
    let encoded = key.encoded(bytes).ok_or(INVALID)?;
    let mut candidate = vec![0f32; reference.len()];
    let measure = |view: Option<Projection<'_>>, dst: &mut [f32]| -> Result<u128> {
        let t = Instant::now();
        team.fill_rows(dst, width, |at, out| {
            let first = at / width;
            if let Some(v) = view {
                route.fold(g, v, first, out)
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
    let mut raw = match timed {
        Some(t) => t,
        None => measure(None, reference)?,
    };
    let mut indexed = 0;
    let mut prepared = 0;
    // Balance the two lookup orders and require the exact same f32 words.
    for (view, total) in [(encoded, &mut indexed), (leaf.view(), &mut prepared)] {
        *total += measure(Some(view), &mut candidate)?;
        require_tensor(
            candidate
                .iter()
                .zip(reference.iter())
                .all(|(a, b)| a.to_bits() == b.to_bits()),
        )?;
    }
    prepared += measure(Some(leaf.view()), &mut candidate)?;
    indexed += measure(Some(encoded), &mut candidate)?;
    raw += measure(None, reference)?;
    Ok((
        Price {
            costs: Economics {
                direct: raw / 2,
                indexed: indexed / 2,
                prepared: prepared / 2,
                construction,
            },
            publication,
        },
        leaf,
    ))
}
