//! One schedule owner per loaded GGML backend. No tensor data or host pointers
//! survive a graph call. Only addresses relative to certified views are retained.
use super::lifecycle::{Event, State};
use super::*;
use std::sync::{
    atomic::{AtomicU64, Ordering::Relaxed},
    Mutex,
};
use std::time::Instant;
use vtensor_matrix_q8::{run, Adt0 as Request, Adt5 as Response};

type Result<T> = std::result::Result<T, BackendError>;
#[derive(Default)]
pub(super) struct Owner {
    state: Mutex<State>,
    pub workspace: Mutex<Workspace>,
    pub costs: Costs,
}
#[derive(Default)]
pub(super) struct Costs {
    pub quotes: super::expert::Quotes,
    pub contributions: std::sync::OnceLock<Vec<rows::Published>>,
    pub lanes: AtomicU64,
    pub quoted: AtomicU64,
    pub quote_cpu: AtomicU64,
    pub routed: AtomicU64,
    pub dense: AtomicU64,
    pub matrix: AtomicU64,
    pub transfer: AtomicU64,
    pub recurrent: AtomicU64,
    pub attention: AtomicU64,
    pub activation: AtomicU64,
    pub other: AtomicU64,
    pub dispatch: AtomicU64,
    pub tail: AtomicU64,
    pub settle: AtomicU64,
    pub address: AtomicU64,
    pub projection: AtomicU64,
    pub contraction: AtomicU64,
    pub materialization: AtomicU64,
    pub synchronization: AtomicU64,
    pub reclamation: AtomicU64,
    pub encoded: AtomicU64,
    pub retained: AtomicU64,
    pub compiled: AtomicU64,
    pub reused: AtomicU64,
    pub substituted: AtomicU64,
    pub selections: AtomicU64,
    pub borrowed: AtomicU64,
    pub fused: AtomicU64,
    pub shared: AtomicU64,
}
pub(super) fn charge(counter: &AtomicU64, start: Instant) {
    counter.fetch_add(start.elapsed().as_nanos() as u64, Relaxed);
}
impl Costs {
    // The caller's synchronization time includes unfinished worker
    // computation. Expose the residual after the last worker separately.
    pub fn synchronize(
        &self,
        dispatch: std::time::Duration,
        tail: std::time::Duration,
        settle: std::time::Duration,
    ) {
        let [a, b, c] = [dispatch, tail, settle].map(|t| t.as_nanos() as u64);
        self.dispatch.fetch_add(a, Relaxed);
        self.tail.fetch_add(b, Relaxed);
        self.settle.fetch_add(c, Relaxed);
        self.synchronization.fetch_add(a + b + c, Relaxed);
    }
    fn publish(&self) {
        let read = |x: &AtomicU64| x.swap(0, Relaxed);
        eprintln!("PRISM_COST {{\"work\":{{\"routed\":{},\"dense\":{},\"matrix\":{},\"transfer\":{},\"recurrent\":{},\"attention\":{},\"activation\":{},\"other\":{},\"dispatch\":{},\"tail\":{},\"settle\":{}}},\"lanes\":{},\"quoted\":{},\"quoteCpu\":{},\"address\":{},\"projection\":{},\"contraction\":{},\"materialization\":{},\"synchronization\":{},\"reclamation\":{},\"encoded\":{},\"retained\":{},\"compiled\":{},\"reused\":{},\"selections\":{},\"borrowed\":{},\"substituted\":{},\"fused\":{},\"shared\":{}}}",
            read(&self.routed),read(&self.dense),read(&self.matrix),read(&self.transfer),read(&self.recurrent),read(&self.attention),read(&self.activation),read(&self.other),read(&self.dispatch),read(&self.tail),read(&self.settle),
            read(&self.lanes),read(&self.quoted),read(&self.quote_cpu),read(&self.address),read(&self.projection),read(&self.contraction),
            read(&self.materialization),read(&self.synchronization),read(&self.reclamation),
            read(&self.encoded),read(&self.retained),read(&self.compiled),read(&self.reused),read(&self.selections),read(&self.borrowed),read(&self.substituted),read(&self.fused),read(&self.shared));
    }
}
impl Owner {
    pub fn enter(&self) -> Result<Graph<'_>> {
        let mut state = self.state.lock().map_err(BackendError::invalid)?;
        if *state == State::Cold {
            state.step(Event::Bind).ok_or(BackendError::InvalidTensor)?;
        }
        state.step(Event::Open).ok_or(BackendError::InvalidTensor)?;
        state
            .step(Event::Dispatch)
            .ok_or(BackendError::InvalidTensor)?;
        Ok(Graph {
            owner: self,
            state,
            terminal: Event::Reject,
        })
    }
}
pub(super) struct Graph<'a> {
    owner: &'a Owner,
    state: std::sync::MutexGuard<'a, State>,
    terminal: Event,
}
impl Graph<'_> {
    pub fn revoke(&mut self) {
        self.terminal = Event::Revoke;
    }
    pub fn confirm(&mut self) {
        self.terminal = Event::Confirm;
    }
}
impl Drop for Graph<'_> {
    fn drop(&mut self) {
        let start = Instant::now();
        self.state
            .step(self.terminal)
            .expect("admitted graph terminal");
        if *self.state == State::Active {
            self.state
                .step(Event::Finish)
                .expect("close confirmed graph");
        }
        // Worker batches are joined before this guard drops, even on error.
        self.state.step(Event::Idle).expect("graph released");
        charge(&self.owner.costs.reclamation, start);
        let mut workspace = self
            .owner
            .workspace
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        workspace.selections.clear();
        workspace.active.clear();
        drop(workspace);
        self.owner.costs.publish();
    }
}

#[derive(Default)]
pub(super) struct Workspace {
    active: std::collections::HashMap<std::any::TypeId, Encoding>,
    scratch: std::collections::HashMap<std::any::TypeId, Box<dyn std::any::Any + Send>>,
    plans: std::collections::HashMap<RowProductPlan, Schedule>,
    pub results: Vec<f32>,
    pub column: Vec<f32>,
    selections: Vec<Selection>,
}
// Share the exact ordered selectors through writes to unrelated intermediates.
// Plans retain only values. Backing spans expire on writes or graph exit.
struct Selection {
    span: std::ops::Range<usize>,
    offsets: Vec<Option<u64>>,
    routes: std::sync::Arc<[u32]>,
}
#[derive(Default)]
pub(super) struct Schedule {
    selectors: Vec<Option<u64>>,
    routes: std::sync::Arc<[u32]>,
    present: bool,
    ready: bool,
    pub addresses: Vec<u64>,
    pub offsets: Vec<u64>,
    pub layout: Vec<Option<(usize, usize)>>,
    pub groups: Vec<(usize, u64, usize, usize)>,
    pub distinct: Vec<usize>,
    pub stride: u64,
    products: Vec<(u64, usize, usize)>,
    inputs: std::collections::HashMap<u64, usize>,
}
// An SSA descriptor is stable only during a synchronous graph call. Check
// the whole backing span on writes, even for a view with holes or aliases.
struct Encoding {
    descriptor: usize,
    bytes: std::ops::Range<usize>,
    inputs: Vec<u64>,
}

impl Workspace {
    pub fn wrote(&mut self, tensor: &Tensor, opaque: bool) -> Result<()> {
        if opaque {
            self.active.clear();
            self.selections.clear();
        }
        if !self.active.is_empty() || !self.selections.is_empty() {
            let size = tensor_span(tensor)?;
            let start = graph_tensor_region(tensor, size)? as usize;
            let end = start.checked_add(size).ok_or(BackendError::Overflow)?;
            self.selections
                .retain(|s| end <= s.span.start || s.span.end <= start);
            self.active
                .retain(|_, e| end <= e.bytes.start || e.bytes.end <= start);
        }
        Ok(())
    }
    // Remove shapes absent from the new graph. Runtime addresses are never keys.
    pub fn retain(&mut self, plans: &[(TensorPtr, ExecutionPlan)]) {
        for (_, plan) in plans {
            if let ExecutionPlan::RowProduct(shape) = plan {
                if let Some(s) = self.plans.get_mut(shape) {
                    s.present = true;
                }
            }
        }
        self.plans.retain(|_, s| std::mem::take(&mut s.present));
    }
    pub fn bind<B: Send + 'static>(
        &mut self,
        plan: &RowProductPlan,
        indices: Option<&TensorInput>,
        weights: &TensorInput,
        costs: &Costs,
        source: &Tensor,
    ) -> Result<(&Schedule, &mut Vec<f32>, &mut Vec<f32>, &mut [Vec<B>], bool)> {
        let RowProductPlan::C0(_, bytes, rows, _, _, visits, outputs, _, _, stride, ..) = *plan;
        let height = usize::try_from(rows).map_err(BackendError::overflow)?;
        let count = usize::try_from(visits).map_err(BackendError::overflow)?;
        let size = usize::try_from(outputs).map_err(BackendError::overflow)?;
        require_tensor(height > 0 && count.checked_mul(height) == Some(size))?;
        let schedule = self.plans.entry(plan.clone()).or_default();
        let ask = |query| run(query).map_err(BackendError::overflow);
        if !schedule.ready {
            schedule.selectors.clear();
            schedule.selectors.try_reserve(count)?;
            for i in 0..visits {
                schedule
                    .selectors
                    .push(match ask(Request::C1(plan.clone(), i))? {
                        Response::C4(at) => Some(at),
                        Response::C2(..) | Response::C5(_) => None,
                        _ => return Err(BackendError::InvalidTensor),
                    });
            }
        }
        let routes = if let Some(tensor) = indices {
            let start = tensor.bytes.as_ptr() as usize;
            let span = start
                ..start
                    .checked_add(tensor.bytes.len())
                    .ok_or(BackendError::Overflow)?;
            if let Some(s) = self
                .selections
                .iter()
                .find(|s| s.span == span && s.offsets == schedule.selectors)
            {
                costs.borrowed.fetch_add(1, Relaxed);
                s.routes.clone()
            } else {
                let mut values = Vec::new();
                values.try_reserve(schedule.selectors.len())?;
                for &at in schedule.selectors.iter().flatten() {
                    values.push(u32::from_ne_bytes(tensor.word(at)?));
                }
                let routes: std::sync::Arc<[u32]> = values.into();
                self.selections.try_reserve(1)?;
                self.selections.push(Selection {
                    span,
                    offsets: schedule.selectors.clone(),
                    routes: routes.clone(),
                });
                costs.selections.fetch_add(1, Relaxed);
                routes
            }
        } else {
            require_tensor(schedule.selectors.iter().all(Option::is_none))?;
            std::sync::Arc::default()
        };
        if schedule.ready && routes == schedule.routes {
            costs.reused.fetch_add(1, Relaxed);
        } else {
            schedule.ready = false;
            schedule.stride = stride;
            schedule.offsets.clear();
            schedule.addresses.clear();
            schedule.inputs.clear();
            schedule.groups.clear();
            schedule.distinct.clear();
            schedule.products.clear();
            schedule.layout.clear();
            schedule.layout.try_reserve(count)?;
            schedule.layout.resize(count, None);
            let mut selected = routes.iter();
            for (column, selector) in schedule.selectors.iter().enumerate() {
                let q = match selector {
                    None => Request::C1(plan.clone(), column as u64),
                    Some(_) => Request::C4(
                        plan.clone(),
                        column as u64,
                        u64::from(*selected.next().ok_or(BackendError::InvalidTensor)?),
                    ),
                };
                let (weight, activation, dest) = match ask(q)? {
                    Response::C2(w, a, d) => (w, a, d),
                    Response::C5(dest) => {
                        schedule.offsets.push(dest);
                        continue;
                    }
                    _ => return Err(BackendError::InvalidTensor),
                };
                schedule.offsets.push(dest);
                let slot = *schedule.inputs.entry(activation).or_insert_with(|| {
                    let next = schedule.addresses.len();
                    schedule.addresses.push(activation);
                    next
                });
                schedule.products.push((weight, slot, column));
            }
            schedule.products.sort_unstable();
            for group in schedule.products.chunk_by(|a, b| a.0 == b.0) {
                let first = schedule.distinct.len();
                let base = group[0].0;
                let end = base
                    .checked_add(
                        (rows - 1)
                            .checked_mul(stride)
                            .ok_or(BackendError::Overflow)?,
                    )
                    .ok_or(BackendError::Overflow)?;
                require_tensor(
                    matches!(ask(Request::C2(plan.clone(),base,0))?,Response::C3(x) if x==base),
                )?;
                require_tensor(
                    matches!(ask(Request::C2(plan.clone(),base,rows-1))?,Response::C3(x) if x==end),
                )?;
                for product in group.chunk_by(|a, b| a.1 == b.1) {
                    schedule.distinct.push(product[0].1);
                }
                let width = schedule.distinct.len() - first;
                for (lane, product) in group.chunk_by(|a, b| a.1 == b.1).enumerate() {
                    for &(_, _, column) in product {
                        schedule.layout[column] = Some((first * height + lane, width));
                    }
                }
                schedule.groups.push((first * height, base, first, width));
            }
            schedule.routes = routes;
            schedule.ready = true;
            costs.compiled.fetch_add(1, Relaxed);
        }
        // A compatible plan may still be attached to a different allocation.
        for &(_, base, _, _) in &schedule.groups {
            let end = base
                .checked_add(
                    (rows - 1)
                        .checked_mul(stride)
                        .ok_or(BackendError::Overflow)?,
                )
                .ok_or(BackendError::Overflow)?;
            let len = usize::try_from(bytes).map_err(BackendError::overflow)?;
            weights.region(end, len)?;
            let n = usize::try_from(end - base)
                .map_err(BackendError::overflow)?
                .checked_add(len)
                .ok_or(BackendError::Overflow)?;
            if costs.contributions.get().is_none()
                && weights.block_lanes == rows::LANES
                && [rows::Grid::Indexed, rows::Grid::Explicit]
                    .iter()
                    .any(|grid| weights.block_bytes == grid.bytes())
            {
                // A standalone contraction discloses one matrix. A routed
                // contraction discloses the selected width for each token.
                let width = match indices {
                    Some(ids) => usize::try_from(ids.ne[0]).map_err(BackendError::overflow)?,
                    None => 1,
                };
                let words = n.checked_mul(width).ok_or(BackendError::Overflow)?
                    / size_of::<rows::Published>();
                let mut bank = Vec::new();
                bank.try_reserve_exact(words)?;
                bank.resize_with(words, rows::Published::empty);
                costs
                    .contributions
                    .set(bank)
                    .map_err(|_| BackendError::InvalidTensor)?;
            }
            if indices.is_some() {
                let view = weights.region(base, n)?;
                static PAGE: OnceLock<usize> = OnceLock::new();
                let page =
                    *PAGE.get_or_init(|| unsafe { libc::sysconf(libc::_SC_PAGESIZE) } as usize);
                require_tensor(page.is_power_of_two())?;
                let at = view.as_ptr() as usize;
                let head = at % page;
                // SAFETY: MADV_WILLNEED only hints, and cannot modify data.
                let rc = unsafe {
                    libc::madvise((at - head) as *mut c_void, n + head, libc::MADV_WILLNEED)
                };
                require_tensor(rc == 0)?;
            }
        }
        if self.results.len() < size {
            self.results.try_reserve(size - self.results.len())?;
        }
        self.results.resize(size, 0.);
        let key = std::any::TypeId::of::<B>();
        // Scalar staging depends on the caller's activation precision. Only
        // canonical packed encodings are functions of the source alone.
        let mut reuse = false;
        if key != std::any::TypeId::of::<f32>() {
            let descriptor = source as *const Tensor as usize;
            let span = tensor_span(source)?;
            let start = graph_tensor_region(source, span)? as usize;
            let bytes = start..start.checked_add(span).ok_or(BackendError::Overflow)?;
            reuse = self.active.get(&key).is_some_and(|e| {
                e.descriptor == descriptor && e.bytes == bytes && e.inputs == schedule.addresses
            });
            if !reuse {
                self.active.insert(
                    key,
                    Encoding {
                        descriptor,
                        bytes,
                        inputs: schedule.addresses.clone(),
                    },
                );
            }
            (if reuse {
                &costs.retained
            } else {
                &costs.encoded
            })
            .fetch_add(schedule.addresses.len() as u64, Relaxed);
        }
        let pool = self
            .scratch
            .entry(std::any::TypeId::of::<B>())
            .or_insert_with(|| Box::new(Vec::<Vec<B>>::new()))
            .downcast_mut::<Vec<Vec<B>>>()
            .ok_or(BackendError::InvalidTensor)?;
        let active = schedule.addresses.len();
        if pool.len() < active {
            pool.try_reserve(active - pool.len())?;
            pool.resize_with(active, Vec::new);
        }
        Ok((
            schedule,
            &mut self.results,
            &mut self.column,
            &mut pool[..active],
            reuse,
        ))
    }
}
