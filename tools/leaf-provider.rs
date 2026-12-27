//! Isolated candidate provider for the verified native GGUF comparison.
//! All effects are scoped to a single loaded backend. Plans never retain
//! a source pointer or an output buffer across submissions.
use super::{
    linear, require_tensor, schedule::Schedule, threadpool::Execution, BackendError, TensorInput,
};
use std::{collections::BTreeMap, sync::Arc, time::Instant};
#[allow(dead_code, unused_attributes)]
#[path = "products/disclosed.rs"]
mod product;
use product::{Activation, Columns, Coordinate, Demand, Grid, IndexBlock, Leaf, Projection, Visit};
include!("catalog.rs");
type Result<T> = std::result::Result<T, BackendError>;
const INVALID: BackendError = BackendError::InvalidTensor;

// The ablation adds a dependency on every selected leaf. Both arms
// execute the same folds with the same grant and publication barriers.
type Address = (Coordinate, Option<Arc<[Coordinate]>>);
struct Resident {
    leaf: Leaf<Box<[IndexBlock]>>,
    demand: Demand,
}
#[derive(Default)]
pub(super) struct Provider {
    cache: BTreeMap<Address, Resident>,
    route_bound: bool,
    events: Vec<Visit>,
    products: Vec<i16>,
    published: bool,
    grid_bytes: usize,
    words: Vec<[i8; product::LANES]>,
    clock: u64,
    hits: u64,
    builds: u64,
    retired: u64,
    shared: u64,
    transported: u64,
    preparation: u128,
    elapsed: u128,
    grant: Option<usize>,
    live: usize,
    peak: usize,
}

impl Provider {
    pub(super) fn end_graph(&mut self) {
        self.published = false;
        if let Some(grant) = self.grant {
            eprintln!("PRISM_COST {{\"projections\":{},\"hits\":{},\"prepared\":{},\"retired\":{},\"columnsReused\":{},\"encodedBytes\":{},\"preparationWorkerNs\":{},\"wallNs\":{},\"grantBytes\":{},\"peakPayloadBytes\":{}}}",self.clock,self.hits,self.builds,self.retired,self.shared,self.transported,self.preparation,self.elapsed,grant,self.peak);
        }
    }

    pub(super) fn apply(
        &mut self,
        execution: &Execution,
        name: &[u8],
        weights: &TensorInput,
        schedule: &Schedule,
        x: &[linear::GroupedQ8Block],
        height: usize,
        out: &mut [f32],
    ) -> Result<()> {
        let start = Instant::now();
        let (stride, ids) = catalog(name).ok_or(INVALID)?;
        let grid = [Grid::Explicit, Grid::Indexed]
            .into_iter()
            .find(|g| g.bytes() == weights.block_bytes)
            .ok_or(INVALID)?;
        require_tensor(
            !x.is_empty()
                && weights.block_lanes == product::LANES
                && schedule.stride as usize == x.len() * grid.bytes()
                && stride == weights.nb[2]
                && stride == height * schedule.stride as usize
                && out.len() == schedule.groups.len() * height,
        )?;
        self.clock += 1;
        let now = self.clock;
        let activations: Vec<_> = x
            .iter()
            .map(|v| Activation {
                codes: &v.codes,
                scale: v.scale,
            })
            .collect();
        let scales: Vec<_> = x.iter().map(|v| v.scale).collect();
        let mut keys = Vec::new();
        for &(pos, base, slot, count) in &schedule.groups {
            let offset = usize::try_from(base).map_err(BackendError::overflow)?;
            require_tensor(
                count == 1
                    && schedule.distinct[slot] == 0
                    && pos == height * keys.len()
                    && offset % stride == 0,
            )?;
            let id = *ids.get(offset / stride).ok_or(INVALID)?;
            let key = Coordinate::new(id, grid, x.len(), height).ok_or(INVALID)?;
            keys.push((key, base));
        }
        let key = keys.first().ok_or(INVALID)?.0;
        let grant = match self.grant {
            Some(b) => b,
            None => {
                self.route_bound = match std::env::var("TRIAL_DEPENDENCY").as_deref() {
                    Ok("selection") => true,
                    Ok("leaves") => false,
                    _ => return Err(INVALID),
                };
                let b = std::env::var("TRIAL_GRANT_BYTES")
                    .map_err(|_| INVALID)?
                    .parse::<usize>()
                    .map_err(|_| INVALID)?;
                self.grant = Some(b);
                b
            }
        };
        let selection = self
            .route_bound
            .then(|| keys.iter().map(|&(k, _)| k).collect::<Arc<[_]>>());
        let address = |k| (k, selection.clone());
        let events = product::visits(x.len()).ok_or(INVALID)?;
        let reuse = self.published
            && self.grid_bytes == grid.bytes()
            && self.words.len() == x.len()
            && self.words.iter().zip(x).all(|(w, a)| w == &a.codes);
        self.events.resize(events, Visit::default());
        let metadata = self.events.capacity() * size_of::<Visit>();
        let plan = Columns::plan(grid, &activations, &mut self.events).ok_or(INVALID)?;
        let slots = plan.slots().ok_or(INVALID)?;
        let scratch = metadata + slots.max(self.products.capacity()) * size_of::<i16>();
        let budget = grant.checked_sub(scratch).ok_or(BackendError::Allocation)?;
        let bytes = key.bytes();
        // Pin all current views before selecting any victims. The admitted
        // model has the same block count in every gate/up projection.
        let mut cold = BTreeMap::new();
        for &(k, base) in &keys {
            if let Some(v) = self.cache.get_mut(&address(k)) {
                v.demand.touch(now).ok_or(INVALID)?;
                self.hits += 1;
            } else {
                cold.insert(k, base);
            }
        }
        let needed = cold.len() * bytes;
        let mut victims = Vec::new();
        if self.live + needed > budget {
            victims.extend(
                self.cache
                    .iter()
                    .filter(|(_, v)| v.demand.last != now)
                    .map(|(k, v)| (k.clone(), v.demand)),
            );
            let count = (self.live + needed - budget).div_ceil(bytes);
            if count < victims.len() {
                victims.select_nth_unstable_by(count, |(_, a), (_, b)| {
                    a.compare(*b, now).expect("monotone provider clock")
                });
                victims.truncate(count);
            }
        }
        for (k, _) in victims {
            if self.live + needed <= budget {
                break;
            }
            self.cache.remove(&k);
            self.live -= k.0.bytes();
            self.retired += 1;
        }
        let room = budget
            .checked_sub(self.live)
            .ok_or(BackendError::Allocation)?
            / bytes;
        let mut pending: Vec<_> = cold
            .into_iter()
            .take(room)
            .map(|(k, b)| (k, b, None))
            .collect();
        if !pending.is_empty() {
            execution.fill(&mut pending, |_, part| {
                for (k, base, dst) in part {
                    let start = Instant::now();
                    let mut blocks = Vec::new();
                    blocks.try_reserve_exact(k.blocks())?;
                    blocks.resize(k.blocks(), IndexBlock::empty());
                    let leaf = k
                        .prepare(weights.region(*base, stride)?, blocks.into_boxed_slice())
                        .ok_or(INVALID)?;
                    // Mapped input has no separate transport submission. All
                    // first-touch and allocation time belongs to preparation.
                    let preparation = u64::try_from(start.elapsed().as_nanos())
                        .map_err(BackendError::overflow)?;
                    *dst = Some(Resident {
                        leaf,
                        demand: Demand {
                            preparation,
                            transport: 0,
                            last: now,
                            interval: None,
                            next: None,
                        },
                    });
                }
                Ok(())
            })?;
        }
        for (k, _, value) in pending {
            let v = value.ok_or(INVALID)?;
            self.preparation += u128::from(v.demand.preparation);
            self.live += k.bytes();
            self.transported += stride as u64;
            self.builds += 1;
            self.cache.insert(address(k), v);
        }
        self.peak = self.peak.max(self.live + scratch);
        let mut views: Vec<Projection<'_>> = Vec::new();
        for (k, base) in keys {
            if let Some(v) = self.cache.get(&address(k)) {
                views.push(v.leaf.view());
            } else {
                views.push(k.encoded(weights.region(base, stride)?).ok_or(INVALID)?);
                self.transported += stride as u64;
            }
        }
        if reuse {
            self.shared += 1;
        } else {
            self.products
                .try_reserve_exact(slots.saturating_sub(self.products.len()))?;
            self.products.resize(slots, 0);
            execution.fill_rows(&mut self.products, plan.width(), |at, dst| {
                plan.publish(at, dst).ok_or(INVALID)
            })?;
            self.grid_bytes = grid.bytes();
            self.words.clear();
            self.words.extend(x.iter().map(|a| a.codes));
            self.published = true;
        }
        let table = &self.products;
        execution.fill(out, |mut at, mut dst| {
            while !dst.is_empty() {
                let row = at % height;
                let n = dst.len().min(height - row);
                let (part, rest) = dst.split_at_mut(n);
                plan.fold(table, views[at / height], &scales, row, part)
                    .ok_or(INVALID)?;
                at += n;
                dst = rest;
            }
            Ok(())
        })?;
        self.elapsed += start.elapsed().as_nanos();
        Ok(())
    }
}
