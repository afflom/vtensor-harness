use super::*;
use crate::arena::{Arena, Epoch};
use alloc::rc::Rc;
use prism_products::provider::{Activation, Kappa, NumericalHost, Provider, Work};

include!("../.local/system/activation.rs");
include!("../.local/system/holds.rs");
include!("../.local/system/economy.rs");

fn page_count() -> usize {
    let width = <Sha256 as Digest>::output_size();
    assert_eq!(DIGESTS.len() % width, 0);
    DIGESTS.len() / width
}

#[inline]
fn authentic(index: usize, page: &[u8]) -> bool {
    let digest = Sha256::digest(page);
    let start = index * digest.len();
    digest[..] == DIGESTS[start..][..digest.len()]
}
#[cfg(target_os = "linux")]
pub use crate::virt::ticks;
#[cfg(target_os = "linux")]
pub fn frequency() -> u64 {
    1_000_000_000
}
#[cfg(target_os = "none")]
pub fn ticks() -> u64 {
    unsafe { crate::platform::prism_ticks() }
}
#[cfg(target_os = "none")]
pub fn frequency() -> u64 {
    unsafe { crate::platform::prism_frequency() }
}

pub struct Board {
    admitted: Kappa,
    totals: Rc<core::cell::Cell<[usize; 3]>>,
}
impl NumericalHost for Board {
    fn capabilities(&self) -> Activation {
        activation()
    }
    fn kappa(data: &[u8]) -> Kappa {
        *blake3::hash(data).as_bytes()
    }
    fn settle_operation(&mut self, identity: Kappa, work: Work, ok: bool) {
        assert!(ok && identity == self.admitted);
        let mut count = self.totals.get();
        count[match work {
            Work::Rms { .. } => 0,
            Work::Hyper { .. } => 1,
            Work::Delta { .. } => 2,
        }] += 1;
        self.totals.set(count)
    }
}
#[derive(Default)]
pub struct Receipt {
    pub window: PriceWindow,
    pub partial_built: usize,
    pub partial_bound: usize,
    pub partial_ticks: u64,
    pub partial_rows: usize,
    pub direct_groups: usize,
    pub shared_groups: usize,
    table_bytes: usize,
    table_stitched: usize,
    pub delta_frames: usize,
    pub initial_rows: usize,
    pub delta_ticks: u64,
    pub captured_rows: usize,
    pub restored_rows: usize,
    pub replay_ticks: u64,
    pub formats: alloc::collections::BTreeMap<u32, (usize, usize, u64)>,
    pub fills: usize,
    pub distinct: usize,
    pub covered: usize,
    pub overflow: usize,
    pub same: usize,
    pub prior: usize,
    pub previous: usize,
    pub reused: usize,
    pub reduced: usize,
    pub reduction_ticks: u64,
    pub mixtures: usize,
    pub skipped_bytes: usize,
    pub retained: usize,
    pub packets: usize,
    pub omitted: usize,
    pub groups: usize,
    pub consumers: usize,
    pub demands: usize,
    pub projections: usize,
    pub partitions: usize,
    pub joined: usize,
    pub ahead: usize,
    pub required_bytes: usize,
    pub streamed_bytes: usize,
    pub ranked: demand::Traffic,
    pub params: usize,
    pub bytes: usize,
    pub io: u64,
    pub verify: u64,
    pub blocks: usize,
    pub prepared: usize,
    pub stitched: usize,
    pub stream: u64,
    pub reads: usize,
    extents: usize,
    batches: usize,
    grouped_reads: usize,
    grouped_pages: usize,
    sealed: usize,
    mapped_bytes: usize,
    pipelined: usize,
    concurrent_pages: usize,
    required_reads: usize,
    pub installed: usize,
    pub shared_fills: usize,
    pub borrowed: usize,
}
impl Receipt {
    fn revisit(&mut self, now: Epoch, previous: Epoch) {
        if previous.request != now.request {
            self.previous += 1
        } else if previous.position != now.position {
            self.prior += 1
        } else {
            self.same += 1
        }
    }
    // No page can escape to the numerical consumer before this entire
    // extent has passed. Each DMA is disjoint from every live worker read.
    unsafe fn receive(
        &mut self,
        drive: &mut virt::Drive,
        price: &mut crate::arena::Costs,
        index: usize,
        ptr: *mut u8,
        len: usize,
    ) {
        assert_eq!(len % PAGE, 0);
        let count = len / PAGE;
        let mut delivery = crate::arena::Delivery::new(count, drive.max_read());
        let waves = delivery.len();
        // Device constraints apply per disjoint extent, not per request.
        self.required_reads += waves;
        let offset = BASE.load(Ordering::Relaxed) + PAGE * index;
        let mut io = 0;
        let mut receive = |first: usize, pages: usize| {
            let t = ticks();
            drive.receive(offset + first * PAGE, ptr.add(first * PAGE), pages * PAGE);
            io += ticks() - t;
            self.reads += 1;
        };
        let start = ticks();
        let mut first = 0;
        let mut next = delivery.next().unwrap();
        receive(first, next);
        let bad = AtomicUsize::new(usize::MAX);
        let concurrent = AtomicUsize::new(0);
        loop {
            let pages = next - first;
            let data = core::slice::from_raw_parts(ptr.add(first * PAGE), pages * PAGE);
            let following = delivery.next().unwrap_or(0);
            team::during(
                pages,
                |lane, range| {
                    for j in range.clone() {
                        let i = index + first + j;
                        let page = &data[j * PAGE..][..PAGE];
                        if !authentic(i, page) {
                            bad.fetch_min(i, Ordering::Relaxed);
                            break;
                        }
                    }
                    if following != 0 && lane != 0 {
                        concurrent.fetch_add(range.len(), Ordering::Relaxed);
                    }
                },
                || {
                    if following != 0 {
                        receive(next, following);
                    }
                },
            );
            let failure = bad.load(Ordering::Relaxed);
            assert!(
                failure == usize::MAX,
                "invalid coefficient page {}",
                failure
            );
            first = next;
            if following == 0 {
                break;
            }
            next += following;
        }
        assert_eq!(first, count);
        // Charge all owner I/O and only exposed checking/join latency.
        let exposed = ticks() - start - io;
        self.io += io;
        self.verify += exposed;
        price.observe(count, io, exposed);
        if waves > 1 {
            self.pipelined += 1;
            self.concurrent_pages += concurrent.into_inner();
        }
        self.fills += count;
        self.extents += 1;
        assert_eq!(self.reads, self.required_reads, "unaccounted transfer");
    }
}
// A file read owns its decoded allocation. A native view borrows only
// immutable ROM, never a lease, staging slot or replaceable arena page.
#[derive(Clone)]
pub enum Parameter {
    #[cfg(target_os = "none")]
    View(&'static [f32]),
    Owned(Rc<V>),
}
impl core::ops::Deref for Parameter {
    type Target = [f32];
    fn deref(&self) -> &[f32] {
        match self {
            #[cfg(target_os = "none")]
            Self::View(v) => v,
            Self::Owned(v) => v,
        }
    }
}

pub struct Store {
    prices: PriceHistory,
    pub archive: context::Archive,
    drive: virt::Drive,
    #[cfg(target_os = "none")]
    shared: crate::mapping::Mapping,
    pub engine: Provider<Board>,
    pub totals: Rc<core::cell::Cell<[usize; 3]>>,
    params: Vec<Option<Parameter>>,
    pub request: usize,
    pub position: usize,
    pub receipt: Receipt,
    pub arena: Arena,
    pub products: reuse::Products,
    pub paths: paths::Paths<decode::Step>,
    pub price: crate::arena::Costs,
    scratch: Vec<u8>,
    staging: Vec<u8>,
    staged: Option<(usize, Epoch)>,
    #[cfg(target_os = "none")]
    gaps: Vec<crate::arena::Span>,
    #[cfg(target_os = "none")]
    loan: Option<crate::arena::Extent>,
}
impl Store {
    pub fn new() -> Self {
        let totals = Rc::new(core::cell::Cell::new([0; 3]));
        let admitted = identity();
        report!(
            "SURFACE {} workers {}",
            blake3::Hash::from_bytes(SURFACE_ID).to_hex(),
            team::width()
        );
        report!("DECODER {}", prism_products::dispatch::DECODER);
        report!("RANK {}", crate::selection::RANK_KEY);
        report!("ARITHMETIC {}", prism_products::dispatch::ARITHMETIC);
        report!(
            "EQUATIONS activation {} reduction {}",
            prism_products::dispatch::ACTIVATION,
            prism_products::dispatch::REDUCTION
        );
        let engine = Provider::activate(
            Board {
                admitted,
                totals: totals.clone(),
            },
            admitted,
        )
        .expect("admission");
        let drive = virt::Drive::new(crate::context::WEIGHTS_DRIVE);
        let pages = page_count();
        assert_eq!(pages, WEIGHT_BYTES.div_ceil(PAGE));
        report!("LENDING {}", holds::PROGRAM_ID);
        let arena = Arena::new(pages, virt::page_capacity(PAGE));
        #[cfg(target_os = "none")]
        let shared = {
            // SAFETY: the launcher validates both adjacent regions against
            // the actual device tree before handing control to the guest.
            let rom = unsafe { crate::heap::rom((SHARED_PAGES + 1) * PAGE) };
            crate::mapping::Mapping::bind(rom, &SHARED_ID, PAGE, ROM_INTERVALS, pages * PAGE)
        };
        let mut store = Self {
            prices: PriceHistory::activate(PriceScope::bind(SURFACE_ID, team::width(), frequency())),
            arena,
            products: Default::default(),
            paths: Default::default(),
            price: Default::default(),
            archive: context::Archive::new(),
            staged: None,
            #[cfg(target_os = "none")]
            gaps: Vec::new(),
            #[cfg(target_os = "none")]
            loan: None,
            engine,
            totals,
            drive,
            #[cfg(target_os = "none")]
            shared,
            params: vec![None; PARAMETER_COUNT],
            request: 0,
            position: 0,
            receipt: Receipt::default(),
            scratch: Vec::new(),
            staging: vec![0; PAGE],
        };
        store.bind_operands();
        store.bind_parameters();
        // Activation reads have separate receipts. They populate fresh
        // backing and must not price restoration into reusable slots.
        store.price = Default::default();
        store
    }
    fn bind_operands(&mut self) {
        let start = ticks();
        // The board's authenticated immutable mapping already owns the
        // entire cover. File-backed providers resolve the ranked grants.
        #[cfg(target_os = "none")]
        let resident = OPERAND_PAGES;
        #[cfg(target_os = "linux")]
        let resident = {
            for &(first, count) in PROJECTION_EXTENTS {
                let Some(run) = self.arena.assign(first, count) else {
                    break;
                };
                // SAFETY: assign reserved disjoint slots. Verification
                // finishes inside the exclusive pin before publication.
                unsafe { self.pinned(&run, first, false, |_| {}) };
                self.arena.publish(first, run, self.epoch());
            }
            self.arena.shared_len()
        };
        let r = core::mem::take(&mut self.receipt);
        report!(
            "OPERANDS required {} resident {} reads {} fills {} io {} verify {} ticks {}",
            OPERAND_PAGES,
            resident,
            r.reads,
            r.fills,
            r.io,
            r.verify,
            ticks() - start
        );
    }
    fn bind_parameters(&mut self) {
        let start = ticks();
        let mut source = 0usize;
        let mut values = 0usize;
        for (slot, &(index, native)) in AT_ACTIVATION.iter().enumerate() {
            let w = LINKED[index];
            assert_eq!(PARAMETERS[index], Some(slot));
            source += w.len;
            values += w.n * w.rows;
            let value = self.realize_parameter(w, native);
            assert_eq!(value.len(), w.n * w.rows);
            self.params[slot] = Some(value);
        }
        let r = core::mem::take(&mut self.receipt);
        report!(
            "BINDINGS active {} guarded {} source_bytes {} view_bytes {} owned_bytes {} fills {} io {} verify {} ticks {}",
            AT_ACTIVATION.len(), PARAMETER_COUNT - AT_ACTIVATION.len(),
            source, source - r.bytes, values * size_of::<f32>() - (source - r.bytes),
            r.fills, r.io, r.verify, ticks() - start
        );
    }
    fn realize_parameter(&mut self, w: Weight, native: bool) -> Parameter {
        #[cfg(target_os = "none")]
        if native {
            return Parameter::View(self.shared.floats(w.off, w.len));
        }
        #[cfg(target_os = "linux")]
        let _ = native;
        Parameter::Owned(Rc::new(w.get(self, None)))
    }
    pub fn parameter(&mut self, index: usize) -> Parameter {
        let slot = PARAMETERS[index].expect("operand has no whole-value demand");
        if let Some(value) = &self.params[slot] {
            self.receipt.params += 1;
            return value.clone();
        }
        assert!(slot >= AT_ACTIVATION.len(), "incomplete activation");
        let value = self.realize_parameter(LINKED[index], false);
        self.params[slot] = Some(value.clone());
        value
    }
    // The operation array owns the split mutable state. Only the owner
    // holds the provider, executes lifecycle transitions and emits receipts.
    pub fn delta_frame(&mut self, heads: [prism_products::provider::Operation<'_>; HEADS]) {
        let start = ticks();
        self.engine
            .compute_frame(heads, |tasks| {
                team::each_mut(tasks, |task| task.execute());
            })
            .expect("incomplete delta frame");
        self.receipt.delta_ticks += ticks() - start;
        self.receipt.delta_frames += 1;
    }
    pub fn epoch(&self) -> Epoch {
        Epoch {
            request: self.request,
            position: self.position,
        }
    }
    pub fn capacity(&self) -> usize {
        self.arena.capacity()
    }
    // Project the actual selected byte ranges through the immutable
    // mapping. Plan the union of missing pages before issuing any DMA.
    // The linear operands still determine the order and extent of each read.
    #[cfg(target_os = "none")]
    pub fn realize(&mut self, weights: impl Iterator<Item = Weight>, workspace: usize) {
        let max = self.drive.max_read() / PAGE;
        let mut gaps = core::mem::take(&mut self.gaps);
        gaps.clear();
        let mut previous = 0;
        let mut protected = 0;
        self.loan = None;
        for w in weights {
            let mut at = w.off;
            let end = at.checked_add(w.len).unwrap();
            assert!(at >= previous && end <= WEIGHT_BYTES);
            previous = end;
            while at < end {
                match self.shared.resolve(at, end) {
                    crate::mapping::Span::Mapped(data) => at += data.len(),
                    crate::mapping::Span::Raw(stop) => {
                        protected = protected.max(self.arena.gaps(
                            &mut gaps,
                            at / PAGE,
                            stop.div_ceil(PAGE),
                            self.staged.map(|x| x.0),
                            max,
                        ));
                        at = stop;
                    }
                }
            }
        }
        if let Some((run, n, resident)) =
            self.arena
                .schedule(&gaps, workspace, protected, &self.price)
        {
            gaps.truncate(n);
            let batch = &gaps[..];
            let mut scope = holds::Scope::open(
                run.slot < virt::page_capacity(PAGE) && run.count <= run.slot + 1,
                holds::cover(
                    page_count(),
                    run.count,
                    batch.iter().map(|p| (p.first, p.count, p.offset)),
                ),
                false,
            );
            let start = ticks();
            let mut io = 0;
            let mut waves = 0;
            let bad = AtomicUsize::new(usize::MAX);
            // SAFETY: the arena assigned a distinct private destination to
            // every span. All transfers complete before a shared read and
            // the team joins before the pin ends. No slot is yet published.
            scope.prepare(|| unsafe {
                virt::pinned(PAGE, run.slot, run.count, |ptr, len| {
                    for wave in batch.chunks(self.drive.parallel_reads()) {
                        let t = ticks();
                        self.drive.gather(BASE.load(Ordering::Relaxed), ptr, wave);
                        io += ticks() - t;
                        waves += 1;
                    }
                    let bytes = core::slice::from_raw_parts(ptr, len);
                    team::run(run.count, |_, range| {
                        let mut j = batch.partition_point(|s| s.end() <= range.start);
                        for page in range {
                            if page == batch[j].end() {
                                j += 1;
                            }
                            let span = batch[j];
                            let index = span.first + (page - span.offset);
                            let data = &bytes[page * PAGE..][..PAGE];
                            if !authentic(index, data) {
                                bad.fetch_min(index, Ordering::Relaxed);
                                break;
                            }
                        }
                    });
                });
                let failure = bad.into_inner();
                assert!(
                    failure == usize::MAX,
                    "invalid coefficient page {}",
                    failure
                );
            });
            let verify = ticks() - start - io;
            self.price.observe(run.count, io, verify);
            let pages = run.count;
            if resident {
                self.arena.publish_group(run, batch, self.epoch());
                self.receipt.installed += pages;
            } else {
                self.loan = Some(run);
                self.receipt.overflow += pages;
            }
            let r = &mut self.receipt;
            r.batches += waves;
            r.grouped_reads += batch.len();
            r.grouped_pages += pages;
            r.reads += batch.len();
            r.required_reads += batch.len();
            r.extents += batch.len();

            r.fills += pages;
            r.io += io;
            r.verify += verify;
        }
        self.gaps = gaps;
    }
    #[cfg(target_os = "none")]
    pub fn end_schedule(&mut self) {
        self.loan = None;
    }
    // Precondition: the caller reserved an exclusive run, or resolved a
    // live verified hit. The pin spans all transfers and every consumer.
    unsafe fn pinned(
        &mut self,
        run: &crate::arena::Extent,
        index: usize,
        verified: bool,
        visit: impl FnOnce(&[u8]),
    ) {
        let mut scope = holds::Scope::open(
            run.slot < virt::page_capacity(PAGE) && run.count <= run.slot + 1,
            holds::cover(page_count(), run.count, [(index, run.count, 0)]),
            verified,
        );
        virt::pinned(PAGE, run.slot, run.count, |ptr, len| {
            scope.prepare(|| {
                self.receipt
                    .receive(&mut self.drive, &mut self.price, index, ptr, len)
            });
            scope.lend(core::slice::from_raw_parts(ptr, len), visit);
        });
    }
    // Deliver a maximal contiguous verified subrange. The driver owns
    // the destination exclusively until completion. The immutable borrow
    // cannot escape the pin or outlive the request.
    fn extent(
        &mut self,
        index: usize,
        limit: usize,
        through: usize,
        decoded_only: bool,
        visit: impl FnOnce(&[u8]),
    ) -> usize {
        let now = self.epoch();
        let mut available = through;
        let mut limit = limit.min(available);
        assert!(limit > 0);
        if let Some((held, _)) = self.staged {
            if held == index {
                self.stage(index, now, visit);
                return 1;
            }
            if held > index {
                available = available.min(held - index);
                limit = limit.min(available);
            }
        }
        #[cfg(target_os = "none")]
        if let Some(lease) = &self.loan {
            if let Some(run) = crate::arena::Span::leased(&self.gaps, lease, index, limit) {
                self.receipt.borrowed += run.count;
                // SAFETY: the lease is above the directory ceiling, its
                // extent is verified and its highest slot remains live.
                unsafe {
                    self.pinned(&run, index, true, visit);
                }
                return run.count;
            }
        }
        if let Some((run, previous)) = self.arena.borrow(index, limit) {
            self.receipt.revisit(now, previous);
            self.receipt.borrowed += run.count;
            // SAFETY: borrow checked ownership and the current heap boundary.
            // No allocation or transfer intervenes before pinning this span.
            unsafe {
                self.pinned(&run, index, true, visit);
            }
            return run.count;
        }
        if let Some((run, epochs)) = self.arena.claim(index, limit) {
            for epoch in epochs {
                self.receipt.revisit(now, core::mem::replace(epoch, now));
            }
            // SAFETY: hit only returns initialized contiguous slots owned
            // by this arena. Nothing allocates before the pin.
            unsafe {
                self.pinned(&run, index, true, visit);
            }
            return run.count;
        }
        if !decoded_only {
            // Coalesce only into free persistent slots. reserve stops at a
            // resident hit and permits at most one page on displacement.

            if let Some(run) = self.arena.reserve(index, available) {
                let count = run.count;
                // SAFETY: reserve removed any displaced address. The arena
                // cannot select this region again during the exclusive borrow.
                unsafe {
                    self.pinned(&run, index, false, visit);
                }
                if self.arena.shared_slot(run.slot) {
                    self.receipt.shared_fills += count;
                }
                self.arena.publish(index, run, now);
                self.receipt.installed += count;
                if count > limit {
                    self.receipt.joined += 1;
                    self.receipt.ahead += count - limit;
                }
                return count.min(limit);
            }
            // Contiguous confirmed operands may share one verified
            // transfer even when they do not win persistent placement.
            if let Some(run) = self.arena.transient(index, available, &self.price) {
                #[cfg(target_os = "none")]
                {
                    self.loan = None;
                }
                // SAFETY: transient excluded the entire span from all
                // live slot lookups before this DMA. Nothing escapes.
                unsafe {
                    self.pinned(&run, index, false, visit);
                }
                let count = run.count;
                self.receipt.overflow += count;
                if count > limit {
                    self.receipt.joined += 1;
                    self.receipt.ahead += count - limit;
                }
                self.arena.retain(index, run, now);
                return count.min(limit);
            }
            self.receipt.overflow += 1;
        } else {
            self.receipt.covered += 1;
        }
        // A transient page is the destination for data with no persistent
        // raw owner. It is consumed in place and never copied into the arena.
        self.stage(index, now, visit);
        1
    }
    fn stage(&mut self, index: usize, now: Epoch, visit: impl FnOnce(&[u8])) {
        let hit = self.staged.filter(|(i, _)| *i == index);
        let mut scope = holds::Scope::open(
            self.staging.len() == PAGE,
            holds::cover(page_count(), 1, [(index, 1, 0)]),
            hit.is_some(),
        );
        if let Some((_, previous)) = hit {
            self.receipt.revisit(now, previous);
        }
        scope.prepare(|| {
            self.staged = None;
            // SAFETY: staging is exclusively owned until receive returns.
            unsafe {
                self.receipt.receive(
                    &mut self.drive,
                    &mut self.price,
                    index,
                    self.staging.as_mut_ptr(),
                    self.staging.len(),
                );
            }
        });
        self.staged = Some((index, now));
        scope.lend(&self.staging, visit);
    }
    fn read_range(
        &mut self,
        disk: usize,
        offset: usize,
        len: usize,
        through: usize,
        parameter: bool,
        mut visit: impl FnMut(&[u8]),
    ) {
        let end = offset.checked_add(len).expect("operand extent");
        let permit = disk == crate::context::WEIGHTS_DRIVE;
        let bound = end <= through && through <= WEIGHT_BYTES;
        assert!(permit && bound);
        self.receipt.bytes += len;
        let mut at = offset;
        while at < end {
            // Stop the driver's read-ahead at the next mapped boundary,
            // even if a joined operand extends beyond it. ROM consumes no
            // slot, lease, DMA or weight restoration price.
            #[cfg(target_os = "none")]
            let through = match self.shared.resolve(at, through) {
                crate::mapping::Span::Mapped(data) => {
                    let used = data.len().min(end - at);
                    let limit = at + used;
                    self.receipt.sealed +=
                        self.arena
                            .mapped(at / PAGE, limit.div_ceil(PAGE), self.request);
                    self.receipt.mapped_bytes += used;
                    holds::Scope::open(permit, bound, true).lend(&data[..used], &mut visit);
                    at = limit;
                    continue;
                }
                crate::mapping::Span::Raw(stop) => stop,
            };
            let index = at / PAGE;
            let skip = at % PAGE;
            let limit = if parameter {
                1
            } else {
                end.div_ceil(PAGE) - index
            };
            // A decoded whole value already has its own owner. Any
            // overlap with a bound projection resolves as a verified hit.
            let decoded_only = parameter;
            let count = self.extent(
                index,
                limit,
                if parameter {
                    limit
                } else {
                    through.div_ceil(PAGE) - index
                },
                decoded_only,
                |data| {
                    let part = &data[skip..];
                    visit(&part[..part.len().min(end - at)]);
                },
            );
            #[cfg(target_os = "none")]
            {
                self.receipt.distinct += self.arena.visit_raw(index, index + count, self.request);
            }
            #[cfg(target_os = "linux")]
            for page in index..index + count {
                self.receipt.distinct += self.arena.visit(page, self.request) as usize;
            }
            at = end.min((index + count) * PAGE);
        }
    }
    pub fn rows(
        &mut self,
        disk: usize,
        offset: usize,
        stride: usize,
        count: usize,
        through: usize,
        mut consume: impl FnMut(&[u8]),
    ) {
        let len = stride.checked_mul(count).unwrap();
        let copied = self.units(disk, offset, len, through, false, stride, &mut consume);
        self.receipt.stitched += copied;
    }
    pub fn table(
        &mut self,
        disk: usize,
        offset: usize,
        len: usize,
        parameter: bool,
        table: table::Table,
        out: &mut V,
    ) {
        let end = offset.checked_add(len).unwrap();
        let copied = self.units(disk, offset, len, end, parameter, table.unit(), |part| {
            table.project(part, out)
        });
        self.receipt.table_bytes += len;
        self.receipt.table_stitched += copied;
    }
    // read_range lends fragments only after integrity verification. Assemble
    // one complete numerical unit if the physical boundary splits it.
    fn units(
        &mut self,
        disk: usize,
        offset: usize,
        len: usize,
        through: usize,
        parameter: bool,
        stride: usize,
        mut consume: impl FnMut(&[u8]),
    ) -> usize {
        let mut split = crate::strips::Rows::new(stride, core::mem::take(&mut self.scratch));
        self.read_range(disk, offset, len, through, parameter, |data| {
            split.push(data, &mut consume)
        });
        let (copied, scratch) = split.finish();
        self.scratch = scratch;
        copied
    }
    pub fn report_extents(&self) {
        report!(
            "REDUCTION scores {} ticks {}",
            self.receipt.reduced,
            self.receipt.reduction_ticks
        );
        report!(
            "PRODUCTS reused {} mixtures {} retained {} charge_bytes {} skipped_matrix_bytes {}",
            self.receipt.reused,
            self.receipt.mixtures,
            self.receipt.retained,
            self.products.charged,
            self.receipt.skipped_bytes
        );
        let (inputs, input_bytes) = self.products.inventory();
        report!(
            "RETAINED inputs {} input_charge {} result_charge {}",
            inputs,
            input_bytes,
            self.products.charged - input_bytes
        );
        let r = &self.receipt;
        let (singles, single_ticks, runs, pages, run_ticks) = self.price.evidence();
        report!(
            "PRICING singles {} single_ticks {} runs {} pages {} run_ticks {}",
            singles,
            single_ticks,
            runs,
            pages,
            run_ticks
        );
        report!(
            "ORDERED terms {} held {} carries {} peak_rows {} full_rows {} row_bytes {}",
            r.ranked.terms,
            r.ranked.held,
            r.ranked.carries,
            r.ranked.peak,
            r.ranked.full,
            H * size_of::<f32>()
        );
        report!(
            "PARTIAL built_blocks {} shared_blocks {} terms {} uses {} bytes {} bind_ticks {}",
            r.partial_built,
            r.partial_bound - r.partial_built,
            r.partial_built * packed::Terms::COUNT,
            r.partial_rows * packed::Terms::PER_ROW,
            r.partial_built * size_of::<packed::Terms>(),
            r.partial_ticks
        );
        self.prices.publish(&r.window);
        report!(
            "GRID direct_groups {} shared_groups {}",
            r.direct_groups,
            r.shared_groups
        );
        report!(
            "TABLE source_bytes {} borrowed_bytes {} stitched_bytes {}",
            r.table_bytes,
            r.table_bytes - r.table_stitched,
            r.table_stitched
        );
        report!(
            "DELTA frames {} heads {} initial_rows {} ticks {}",
            r.delta_frames,
            HEADS,
            r.initial_rows,
            r.delta_ticks
        );
        report!(
            "CORRECTIONS captured_rows {} restored_rows {} replay_ticks {}",
            r.captured_rows,
            r.restored_rows,
            r.replay_ticks
        );
        report!(
            "GROUPS projections {} partitions {} joined_reads {} following_pages {}",
            r.projections,
            r.partitions,
            r.joined,
            r.ahead
        );
        report!(
            "RESIDENCY shared_pages {} shared_fills {} leased_pages {}",
            if cfg!(target_os = "none") {
                SHARED_PAGES
            } else {
                self.arena.shared_len()
            },
            r.shared_fills,
            r.borrowed
        );
        report!("WORKSPACE transient_pages {}", self.arena.workspace());
        report!(
            "SCHEDULE waves {} reads {} pages {} submissions {}",
            r.batches,
            r.grouped_reads,
            r.grouped_pages,
            r.reads - r.grouped_reads + r.batches
        );
        assert_eq!(r.installed + r.covered + r.overflow, r.fills);
        report!(
            "INTEGRITY sealed_pages {} checked_pages {}",
            r.sealed,
            r.fills
        );
        report!(
            "SOURCE mapped_bytes {} raw_bytes {}",
            r.mapped_bytes,
            r.bytes - r.mapped_bytes
        );
        report!(
            "READ_PLAN max_pages {} required_reads {}",
            self.drive.max_read() / PAGE,
            r.required_reads
        );
        report!(
            "DELIVERY extents {} pipelined {} worker_pages {}",
            r.extents,
            r.pipelined,
            r.concurrent_pages
        );
        report!(
            "EXTENTS reads {} verified {} direct_bytes {} transient_bytes {} resident_pages {}",
            r.reads,
            r.fills,
            r.installed * PAGE,
            (r.covered + r.overflow) * PAGE,
            self.arena.inventory_len()
        );
    }
}
fn activation() -> Activation {
    let lanes = team::width().try_into().unwrap();
    Activation {
        model: MODEL_ID,
        weights: WEIGHT_ID,
        surface: SURFACE_ID,
        available: lanes,
        workers: lanes,
    }
}
pub fn identity() -> Kappa {
    let value = Board::kappa(
        &activation()
            .encode()
            .expect("invalid provider capabilities"),
    );
    if team::width() == 1 {
        assert_eq!(value, SERIAL_ID);
    }
    value
}

// A producer identifies this activation's executable surface. The state
// contract is the independently compiled closure of portable dependencies.
#[cfg(target_os = "none")]
pub fn contract() -> Kappa {
    CONTINUATION_ID
}
#[cfg(target_os = "none")]
pub fn producer() -> Kappa {
    SURFACE_ID
}
