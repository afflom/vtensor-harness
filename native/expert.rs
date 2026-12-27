//! Price exactly the IQ3 row implementations that consume the live, ordered
//! activation slots. Only the decision survives a graph, never a host view.
use super::{
    linear, require_tensor,
    rows::{Expert, Grid},
    schedule::Costs,
    BackendError,
};
use std::{
    collections::HashMap,
    hint::black_box,
    sync::{atomic::Ordering::Relaxed, Arc, Mutex, OnceLock},
};

#[derive(Clone, Copy, Hash, PartialEq, Eq)]
struct Geometry {
    indexed: bool,
    encoded_bytes: usize,
    slots: usize,
    stride: u64,
    workers: usize,
    routed: bool,
}
#[derive(Clone, Copy, PartialEq, Eq)]
enum Strategy {
    Fused,
    Shared,
    Dictionary,
}
#[derive(Default)]
pub(super) struct Quotes(Mutex<HashMap<Geometry, Arc<OnceLock<Option<Strategy>>>>>);

struct Row<'a> {
    grid: Grid,
    weights: &'a [u8],
    inputs: &'a [Vec<linear::GroupedQ8Block>],
    slots: &'a [usize],
    contributions: &'a [super::rows::Published],
}
impl Row<'_> {
    // The same entry point prices and executes a full row. The fused kernel
    // consumes slot pairs and the odd tail. The shared kernel expands each
    // encoded block once, preserving the float fold of each individual slot.
    fn apply(&self, strategy: Strategy, out: &mut [f32]) -> Result<(), BackendError> {
        let invalid = BackendError::InvalidTensor;
        out.fill(0.);
        let blocks = self.weights.chunks_exact(self.grid.bytes()).enumerate();
        match strategy {
            Strategy::Fused => {
                let (pairs, tail) = self.slots.as_chunks::<2>();
                let (sums, last) = out.as_chunks_mut::<2>();
                for (k, block) in blocks {
                    for (&[i, j], y) in pairs.iter().zip(sums.iter_mut()) {
                        let a = &self.inputs[i][k];
                        let b = &self.inputs[j][k];
                        let [u, v] =
                            Expert::pair(self.grid, block, [a.scale, b.scale], &a.codes, &b.codes)
                                .ok_or(invalid)?;
                        y[0] += u;
                        y[1] += v;
                    }
                    if let Some(&i) = tail.first() {
                        let x = &self.inputs[i][k];
                        last[0] +=
                            Expert::contract(self.grid, block, x.scale, &x.codes).ok_or(invalid)?;
                    }
                }
            }
            Strategy::Dictionary => {
                for (k, block) in blocks {
                    let dictionary =
                        super::rows::Substitution::prepare(self.grid, block).ok_or(invalid)?;
                    for (&i, y) in self.slots.iter().zip(out.iter_mut()) {
                        let x = &self.inputs[i][k];
                        *y += dictionary.resolve(x.scale, &x.codes, self.contributions);
                    }
                }
            }
            Strategy::Shared => {
                for (k, block) in blocks {
                    let expert = Expert::prepare(self.grid, block).ok_or(invalid)?;
                    for (&i, y) in self.slots.iter().zip(out.iter_mut()) {
                        let x = &self.inputs[i][k];
                        *y += expert.term(x.scale, &x.codes);
                    }
                }
            }
        }
        for y in out {
            *y = self.grid.normalize(*y).ok_or(invalid)?;
        }
        Ok(())
    }
    fn quote(&self, costs: &Costs) -> Option<Strategy> {
        let mut reference = Vec::new();
        reference.try_reserve_exact(self.slots.len()).ok()?;
        reference.resize(self.slots.len(), 0.);
        let mut trial = Vec::new();
        trial.try_reserve_exact(self.slots.len()).ok()?;
        trial.resize(self.slots.len(), 0.);
        let mut measure = |path, buf: &mut [f32]| {
            let start = cpu()?;
            black_box(self).apply(path, black_box(buf)).ok()?;
            let elapsed = cpu()?.checked_sub(start)?;
            costs.quote_cpu.fetch_add(elapsed, Relaxed);
            Some(elapsed)
        };
        let mut fused = measure(Strategy::Fused, &mut reference)?;
        let mut shared = measure(Strategy::Shared, &mut trial)?;
        let same = |a: &[f32], b: &[f32]| a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits());
        if !same(&reference, &trial) {
            return None;
        }
        let mut dictionary = measure(Strategy::Dictionary, &mut trial)?;
        if !same(&reference, &trial) {
            return None;
        }
        dictionary = dictionary.checked_add(measure(Strategy::Dictionary, &mut trial)?)?;
        if !same(&reference, &trial) {
            return None;
        }
        // Reverse order on the same admitted row to balance first access.
        shared = shared.checked_add(measure(Strategy::Shared, &mut trial)?)?;
        fused = fused.checked_add(measure(Strategy::Fused, &mut reference)?)?;
        if !same(&reference, &trial) {
            return None;
        }
        costs.quoted.fetch_add(1, Relaxed);
        Some(if dictionary < fused.min(shared) {
            Strategy::Dictionary
        } else if fused <= shared {
            Strategy::Fused
        } else {
            Strategy::Shared
        })
    }
}
fn cpu() -> Option<u64> {
    // SAFETY: the thread clock writes a complete timespec on success.
    let mut t = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    if unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) } != 0 {
        return None;
    }
    std::time::Duration::new(t.tv_sec.try_into().ok()?, t.tv_nsec.try_into().ok()?)
        .as_nanos()
        .try_into()
        .ok()
}

pub(super) struct Run<'a> {
    costs: &'a Costs,
    workers: usize,
    stride: u64,
    routed: bool,
    last: Option<(Geometry, Strategy)>,
    dictionary: u64,
    fused: u64,
    shared: u64,
    lanes: u64,
}
impl<'a> Run<'a> {
    pub fn new(costs: &'a Costs, workers: usize, stride: u64, routed: bool) -> Self {
        Self {
            costs,
            workers,
            stride,
            routed,
            last: None,
            dictionary: 0,
            fused: 0,
            shared: 0,
            lanes: 0,
        }
    }
    pub fn apply(
        &mut self,
        grid: Grid,
        weights: &[u8],
        inputs: &[Vec<linear::GroupedQ8Block>],
        slots: &[usize],
        out: &mut [f32],
    ) -> Result<(), BackendError> {
        require_tensor(!slots.is_empty() && slots.len() == out.len())?;
        let key = Geometry {
            indexed: matches!(grid, Grid::Indexed),
            encoded_bytes: weights.len(),
            slots: slots.len(),
            stride: self.stride,
            workers: self.workers,
            routed: self.routed,
        };
        let row = Row {
            grid,
            weights,
            inputs,
            slots,
            contributions: self
                .costs
                .contributions
                .get()
                .ok_or(BackendError::InvalidTensor)?,
        };
        let strategy = if let Some((_, s)) = self.last.filter(|(g, _)| g == &key) {
            s
        } else {
            let cell = self
                .costs
                .quotes
                .0
                .lock()
                .map_err(BackendError::invalid)?
                .entry(key)
                .or_default()
                .clone();
            let s = cell
                .get_or_init(|| row.quote(self.costs))
                .ok_or(BackendError::InvalidTensor)?;
            self.last = Some((key, s));
            s
        };
        row.apply(strategy, out)?;
        match strategy {
            Strategy::Fused => self.fused += 1,
            Strategy::Shared => self.shared += 1,
            Strategy::Dictionary => self.dictionary += 1,
        }
        self.lanes += slots.len() as u64;
        Ok(())
    }
}
impl Drop for Run<'_> {
    fn drop(&mut self) {
        if self.lanes != 0 {
            self.costs.substituted.fetch_add(self.dictionary, Relaxed);
            self.costs.fused.fetch_add(self.fused, Relaxed);
            self.costs.shared.fetch_add(self.shared, Relaxed);
            self.costs.lanes.fetch_add(self.lanes, Relaxed);
        }
    }
}
