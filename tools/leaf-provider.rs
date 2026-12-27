//! Provider used by the isolated Qwen comparison. One owner per backend.
use super::{
    expert, linear, require_tensor, schedule::Schedule, threadpool::Execution, BackendError,
    TensorInput,
};
use std::{collections::BTreeMap, time::Instant};
#[path = "products/admission.rs"]
mod admission;
#[path = "leaf-x86.rs"]
mod lane;
#[allow(dead_code, unused_attributes)]
#[path = "products/disclosed.rs"]
mod product;
use admission::{History, Quote};
use lane::{Kernel, View};
use product::{
    symbols::{Block, Operand},
    Choice, Coordinate, Demand, Grid,
};
include!("catalog.rs");
type Result<T> = std::result::Result<T, BackendError>;
const INVALID: BackendError = BackendError::InvalidTensor;
type Input = Vec<linear::GroupedQ8Block>;
type Geometry = (usize, usize, usize, usize, usize);
type Group = (usize, u64, usize, usize);
type Prepared = Box<[Block]>;
type Direct<'a> = dyn Fn(&mut expert::Run<'_>, u64, &[usize], &mut [f32]) -> Result<()> + Sync + 'a;
// Pricing uses one CPU clock domain on the owning thread. Keep an
// independent wall interval for worker descheduling and mapped-page waits.
struct Cpu(u128);
impl Cpu {
    fn start() -> Result<Self> {
        let mut t = libc::timespec {
            tv_sec: 0,
            tv_nsec: 0,
        };
        // SAFETY: a valid output timespec for this thread, no shared state.
        let rc = unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) };
        require_tensor(rc == 0 && t.tv_sec >= 0 && t.tv_nsec >= 0)?;
        Ok(Self(
            std::time::Duration::new(t.tv_sec as u64, t.tv_nsec as u32).as_nanos(),
        ))
    }
    fn elapsed(self) -> Result<u128> {
        Self::start()?.0.checked_sub(self.0).ok_or(INVALID)
    }
}

struct Resident {
    leaf: Prepared,
    demand: Demand,
}
fn acquire(key: Coordinate) -> Result<Prepared> {
    let mut grant = Vec::new();
    grant.try_reserve_exact(key.blocks())?;
    grant.resize(key.blocks(), Block::EMPTY);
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
    history: BTreeMap<Coordinate, History>,
    quotes: BTreeMap<Geometry, Quote>,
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
    allocation: u128,
    observed: u64,
    contested: u64,
    declined: u64,
    prefetch: u128,
    requests: u64,
    borrowed_bytes: u64,
    worker_passes: u64,
    reoccupied: u64,
    prompt_publications: u64,
    worker_cpu: u128,
    worker_span: u128,
    hint_cpu: u128,
    allocation_cpu: u128,
    probe_cpu: u128,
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
                "\"quotes\":{},\"quoteBytes\":{},\"quoteNs\":{},\"publicationCpuNs\":{},",
                "\"allocationNs\":{},\"observations\":{},\"contested\":{},\"declined\":{},",
                "\"prefetchNs\":{},\"prefetches\":{},\"borrowedSourceBytes\":{},\"workerPasses\":{},",
                "\"workerCpuNs\":{},\"workerSpanNs\":{},\"hintCpuNs\":{},\"allocationCpuNs\":{},\"probeCpuNs\":{},",
                "\"reoccupied\":{},\"promptPublications\":{},\"wallNs\":{},\"promptNs\":{},\"grantBytes\":{},\"peakPayloadBytes\":{}}}"),
                self.projections,self.prompt,self.clock,self.plans,self.reuses,self.hits,self.builds,self.retired,
                self.direct,self.indexed,self.built_inputs,self.borrowed_inputs,self.encoded,self.quotes.len(),self.quote_bytes,
                self.quote_ns,self.preparation,self.allocation,self.observed,self.contested,self.declined,self.prefetch,self.requests,self.borrowed_bytes,self.worker_passes,self.worker_cpu,self.worker_span,self.hint_cpu,self.allocation_cpu,self.probe_cpu,self.reoccupied,self.prompt_publications,self.elapsed,self.prompt_ns,grant,self.peak);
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
        // All consumers in this projection are pinned. Across the remaining
        // equal-size grants the retirement order is invariant until the join.
        let mut victims = None;
        let mut pending = BTreeMap::new();
        let mut reserved = 0;
        let mut modes = Vec::new();
        let mut views = Vec::new();
        let mut slots = Vec::new();
        let mut elapsed = vec![0u128; keys.len()];
        let mut resolved = Vec::new();
        let mut transfers = Vec::new();
        let geometry = |g: usize| (grid.bytes(), blocks, height, s.groups[g].3, team.threads);
        for (g, &key) in keys.iter().enumerate() {
            let (at, base, slot, width) = s.groups[g];
            self.clock += 1;
            let resident = self.cache.contains_key(&key);
            let mut hint_ns = 0;
            let mut raw = None;
            let mut measured = None;
            let shape = geometry(g);
            let probe = scratch + size + width * height * size_of::<f32>();
            if !resident
                && kernel.is_some()
                && !self.quotes.contains_key(&shape)
                && self.live + reserved + probe <= grant
            {
                self.peak = self.peak.max(self.live + reserved + probe);
                let bytes = weights.region(base, stride)?;
                hint_ns = self.request_source(bytes)?;
                raw = Some(bytes);
                let t = Instant::now();
                let cpu = Cpu::start()?;
                let (quote, leaf) = calibrate(
                    team,
                    kernel.ok_or(INVALID)?,
                    &operands[slot..slot + width],
                    &route,
                    g,
                    key,
                    bytes,
                    s.stride,
                    &direct,
                    &mut out[at..at + height * width],
                )?;
                self.probe_cpu += cpu.elapsed()?;
                self.quote_ns += t.elapsed().as_nanos();
                self.quote_bytes += stride as u64;
                measured = Some(leaf);
                self.quotes.insert(shape, quote);
            }
            let price = self
                .quotes
                .get(&shape)
                .map(|q| q.prices().ok_or(INVALID))
                .transpose()?;
            let mut mode = match price {
                Some(p) => self
                    .history
                    .entry(key)
                    .or_default()
                    .select(
                        p,
                        resident,
                        self.clock,
                        (grant.saturating_sub(scratch) / size) as u64,
                    )
                    .ok_or(INVALID)?,
                // No provider quote is needed to use an already sealed
                // coordinate without touching the original mapping.
                None if resident => Choice::Borrow,
                None => Choice::Direct,
            };
            if mode != Choice::Borrow && raw.is_none() {
                let bytes = weights.region(base, stride)?;
                hint_ns = self.request_source(bytes)?;
                self.encoded += stride as u64;
                raw = Some(bytes);
            }
            transfers.push(hint_ns);
            let mut vacant = None;
            if mode == Choice::Prepare {
                let p = price.ok_or(INVALID)?;
                let mut admit = !pending.contains_key(&key);
                if admit && self.live + reserved + scratch + size > grant {
                    self.contested += 1;
                    let order =
                        victims.get_or_insert_with(|| self.retirement_order(mark, keys.len() - g));
                    let history = self.history.get(&key).ok_or(INVALID)?;
                    let bid = history.demand(
                        mark,
                        u64::try_from(p.construction).map_err(BackendError::overflow)?,
                        hint_ns,
                    );
                    admit = match order.last() {
                        Some((_, v)) => history.displaces(bid, *v).ok_or(INVALID)?,
                        None => false,
                    };
                    if admit {
                        let (id, _) = order.pop().ok_or(INVALID)?;
                        require_tensor(id.bytes() == size)?;
                        vacant = Some(self.remove(id)?);
                    } else {
                        self.declined += 1;
                    }
                }
                if !admit {
                    mode = if p.indexed < p.direct {
                        Choice::Indexed
                    } else {
                        Choice::Direct
                    };
                }
            }
            resolved.push(measured.is_some());
            match mode {
                Choice::Direct => self.direct += 1,
                Choice::Indexed => self.indexed += 1,
                Choice::Borrow => {
                    self.hits += 1;
                    self.borrowed_bytes += stride as u64;
                }
                Choice::Prepare => {
                    let leaf = match measured {
                        Some(v) => v,
                        None => {
                            let start = Instant::now();
                            // The victim was unpinned and has been removed from
                            // the index. Every block is overwritten by the same
                            // disjoint row grants checked before publication.
                            let cpu = Cpu::start()?;
                            let v = if let Some(storage) = vacant {
                                require_tensor(storage.len() == key.blocks())?;
                                self.reoccupied += 1;
                                storage
                            } else {
                                acquire(key)?
                            };
                            elapsed[g] = cpu.elapsed()?;
                            self.allocation_cpu += elapsed[g];
                            self.allocation += start.elapsed().as_nanos();
                            v
                        }
                    };
                    require_tensor(pending.insert(key, (g, leaf)).is_none())?;
                    reserved += size;
                }
            }
            self.peak = self.peak.max(self.live + reserved + scratch);
            modes.push(mode);
            views.push(raw.map(View::Encoded));
        }
        for (g, key) in keys.iter().enumerate() {
            if modes[g] == Choice::Borrow {
                views[g] = Some(View::Resident(&self.cache.get(key).ok_or(INVALID)?.leaf));
            }
            slots.push(&operands[s.groups[g].2..s.groups[g].2 + s.groups[g].3]);
        }

        // The route gives exclusive slices to both outputs of a publishing
        // job. Their borrows end at the same barrier as all other folds.
        let mut targets: Vec<Option<&mut [Block]>> = (0..keys.len()).map(|_| None).collect();
        for (g, leaf) in pending.values_mut() {
            if !resolved[*g] {
                targets[*g] = Some(leaf);
            }
        }
        let mut jobs = Vec::with_capacity(route.pieces.len());
        let mut rest = out;
        for &(g, first, n) in &route.pieces {
            let (chunk, tail) = rest.split_at_mut_checked(n).ok_or(INVALID)?;
            rest = tail;
            if resolved[g] {
                continue;
            }
            let dst = if let Some(rem) = targets[g].take() {
                let len = (n / slots[g].len()) * blocks;
                let (work, next) = rem.split_at_mut_checked(len).ok_or(INVALID)?;
                targets[g] = Some(next);
                Some(work)
            } else {
                None
            };
            jobs.push((g, first, chunk, dst, 0u128, 0u128));
        }
        require_tensor(rest.is_empty() && targets.into_iter().flatten().all(|v| v.is_empty()))?;
        if !jobs.is_empty() {
            let mut workers = vec![(); team.threads.min(jobs.len())];
            let next = super::tickets(&mut jobs);
            team.fill(&mut workers, |_, _| {
                let mut run = expert::Run::new(&team.owner.costs, team.threads, s.stride, true);
                while let Some((_, (g, first, dst, publish, ticks, span))) = next() {
                    let t = Instant::now();
                    let cpu = Cpu::start()?;
                    if let Some(grant) = publish {
                        let Some(View::Encoded(bytes)) = views[*g] else {
                            return Err(INVALID);
                        };
                        let begin = *first * s.stride as usize;
                        let len = grant.len() * grid.bytes();
                        kernel
                            .ok_or(INVALID)?
                            .publish(
                                bytes.get(begin..begin + len).ok_or(INVALID)?,
                                grant,
                                slots[*g],
                                dst,
                            )
                            .ok_or(INVALID)?;
                    } else if modes[*g] != Choice::Direct {
                        kernel
                            .ok_or(INVALID)?
                            .fold(views[*g].ok_or(INVALID)?, slots[*g], *first, dst)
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
                    *ticks = cpu.elapsed()?;
                    *span = t.elapsed().as_nanos();
                }
                Ok(())
            })?;
            self.worker_passes += 1;
        }
        for (g, _, _, _, ticks, span) in jobs {
            self.worker_cpu += ticks;
            self.worker_span += span;
            elapsed[g] += ticks;
            if modes[g] == Choice::Prepare {
                self.preparation += ticks;
            }
        }
        for (g, &mode) in modes.iter().enumerate() {
            if !resolved[g] {
                if let Some(quote) = self.quotes.get_mut(&geometry(g)) {
                    quote.observe(mode, elapsed[g]).ok_or(INVALID)?;
                    self.observed += 1;
                }
            }
        }
        for (key, (g, leaf)) in pending {
            let price = self
                .quotes
                .get(&geometry(g))
                .and_then(|q| q.prices())
                .ok_or(INVALID)?;
            let history = self.history.get_mut(&key).ok_or(INVALID)?;
            let cost = u64::try_from(price.construction).map_err(BackendError::overflow)?;
            let demand = history.demand(mark, cost, transfers[g]);
            history.published();
            require_tensor(self.cache.insert(key, Resident { leaf, demand }).is_none())?;
            self.live += key.bytes();
            self.builds += 1;
            if x.len() > 1 {
                self.prompt_publications += 1;
            }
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
    fn request_source(&mut self, bytes: &[u8]) -> Result<u64> {
        let t = Instant::now();
        let c = Cpu::start()?;
        super::schedule::prefetch(bytes)?;
        let cpu = c.elapsed()?;
        self.hint_cpu += cpu;
        let ns = t.elapsed().as_nanos();
        self.requests += 1;
        self.prefetch += ns;
        u64::try_from(cpu).map_err(BackendError::overflow)
    }
    fn retirement_order(&self, now: u64, count: usize) -> Vec<(Coordinate, Demand)> {
        let mut v: Vec<_> = self
            .cache
            .iter()
            .filter(|(_, v)| v.demand.last != now)
            .map(|(&key, v)| (key, v.demand))
            .collect();
        // At most one victim can be consumed per unresolved group. Rank
        // only this prefix, breaking ties by immutable coordinate.
        let rank = |(ka, a): &(Coordinate, Demand), (kb, b): &(Coordinate, Demand)| {
            a.compare(*b, now)
                .expect("monotone provider clock")
                .then_with(|| ka.cmp(kb))
        };
        if count < v.len() {
            v.select_nth_unstable_by(count, rank);
            v.truncate(count);
        }
        v.sort_unstable_by(|a, b| rank(b, a));
        v
    }
    fn remove(&mut self, key: Coordinate) -> Result<Prepared> {
        let old = self.cache.remove(&key).ok_or(INVALID)?;
        self.retired += 1;
        self.live -= key.bytes();
        Ok(old.leaf)
    }
    fn retire(&mut self, required: usize, grant: usize, mark: u64) -> Result<bool> {
        if self.live + required <= grant {
            return Ok(true);
        }
        let mut victims = self.retirement_order(mark, self.cache.len());
        if self.live + required - grant > victims.iter().map(|(k, _)| k.bytes()).sum::<usize>() {
            return Ok(false);
        }
        while self.live + required > grant {
            self.remove(victims.pop().ok_or(INVALID)?.0)?;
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
) -> Result<(Quote, Prepared)> {
    // Use complete projections on one lane. Subsequent samples sum actual
    // disjoint slices in the shared pass, without a barrier per expert.
    let (_, base, _, width) = route.groups[g];
    let mut candidate = vec![0f32; reference.len()];
    let mut quote = Quote::default();
    let mut run = expert::Run::new(&team.owner.costs, team.threads, stride, true);
    let t = Cpu::start()?;
    for (i, row) in reference.chunks_exact_mut(width).enumerate() {
        direct(&mut run, base + i as u64 * stride, route.active(g), row)?;
    }
    quote.observe(Choice::Direct, t.elapsed()?).ok_or(INVALID)?;
    let matches = |y: &[f32]| {
        y.iter()
            .zip(reference.iter())
            .all(|(v, w)| v.to_bits() == w.to_bits())
    };
    let t = Cpu::start()?;
    let mut leaf = acquire(key)?;
    kernel
        .publish(bytes, &mut leaf, inputs, &mut candidate)
        .ok_or(INVALID)?;
    quote
        .observe(Choice::Prepare, t.elapsed()?)
        .ok_or(INVALID)?;
    require_tensor(matches(&candidate))?;
    for (mode, view) in [
        (Choice::Indexed, View::Encoded(bytes)),
        (Choice::Borrow, View::Resident(&leaf)),
    ] {
        let t = Cpu::start()?;
        kernel
            .fold(view, inputs, 0, &mut candidate)
            .ok_or(INVALID)?;
        quote.observe(mode, t.elapsed()?).ok_or(INVALID)?;
        require_tensor(matches(&candidate))?;
    }
    Ok((quote, leaf))
}
