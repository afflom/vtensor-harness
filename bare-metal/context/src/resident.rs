use super::*;
use crate::arena::{Arena, Epoch};
use alloc::rc::Rc;
use prism_products::provider::{Activation, Kappa, NumericalHost, Provider, Work};

include!("../.local/system/activation.rs");
#[cfg(target_os = "linux")]
pub use crate::virt::ticks;
#[cfg(target_os = "linux")]
pub fn frequency() -> u64 {
    1_000_000_000
}
#[cfg(target_os = "none")]
pub fn ticks() -> u64 {
    let t: u64;
    unsafe {
        core::arch::asm!("isb","mrs {}, cntvct_el0",out(reg)t,options(nostack,preserves_flags))
    };
    t
}
#[cfg(target_os = "none")]
pub fn frequency() -> u64 {
    let t: u64;
    unsafe { core::arch::asm!("mrs {}, cntfrq_el0",out(reg)t,options(nostack,preserves_flags)) };
    t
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
    pub formats: alloc::collections::BTreeMap<u32, (usize, usize, u64)>,
    pub fills: usize,
    pub distinct: usize,
    pub covered: usize,
    pub overflow: usize,
    pub same: usize,
    pub prior: usize,
    pub previous: usize,
    pub packets: usize,
    pub consumers: usize,
    pub demands: usize,
    pub projections: usize,
    pub required_bytes: usize,
    pub streamed_bytes: usize,
    pub params: usize,
    pub bytes: usize,
    pub io: u64,
    pub verify: u64,
    pub blocks: usize,
    pub prepared: usize,
    pub stitched: usize,
    pub stream: u64,
    pub reads: usize,
    pub installed: usize,
}
impl Receipt {
    fn verify(&mut self, price: &mut crate::arena::Costs, start: u64, index: usize, data: &[u8]) {
        let loaded = ticks();
        assert_eq!(data.len() % PAGE, 0);
        let count = data.len() / PAGE;
        let bad = AtomicUsize::new(usize::MAX);
        team::run(count, |_, range| {
            for j in range {
                let i = index + j;
                let page = &data[j * PAGE..][..PAGE];
                if Sha256::digest(page)[..] != DIGESTS[i * 32..][..32] {
                    bad.fetch_min(i, Ordering::Relaxed);
                    break;
                }
            }
        });
        let failure = bad.into_inner();
        assert!(
            failure == usize::MAX,
            "invalid coefficient page {}",
            failure
        );
        self.io += loaded - start;
        let checked = ticks() - loaded;
        self.verify += checked;
        price.observe(count, loaded - start, checked);
        self.fills += count;
        self.reads += 1;
    }
}
pub struct Store {
    pub archive: context::Archive,
    pub batch: usize,
    drive: virt::Drive,
    pub engine: Provider<Board>,
    pub totals: Rc<core::cell::Cell<[usize; 3]>>,
    pub params: alloc::collections::BTreeMap<usize, Rc<[f32]>>,
    pub request: usize,
    pub position: usize,
    pub receipt: Receipt,
    pub arena: Arena,
    price: crate::arena::Costs,
    scratch: Vec<u8>,
    staging: Vec<u8>,
    staged: Option<(usize, Epoch)>,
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
        let engine = Provider::activate(
            Board {
                admitted,
                totals: totals.clone(),
            },
            admitted,
        )
        .expect("admission");
        let drive = virt::Drive::new(0);
        let pages = DIGESTS.len() / 32;
        let arena = Arena::new(pages, virt::page_capacity(PAGE));
        Self {
            arena,
            price: Default::default(),
            archive: context::Archive::new(),
            batch: context::batch(),
            staged: None,
            engine,
            totals,
            drive,
            params: Default::default(),
            request: 0,
            position: 0,
            receipt: Receipt::default(),
            scratch: Vec::new(),
            staging: vec![0; PAGE],
        }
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
    fn revisit(&mut self, previous: Epoch) {
        if previous.request != self.request {
            self.receipt.previous += 1
        } else if previous.position != self.position {
            self.receipt.prior += 1
        } else {
            self.receipt.same += 1
        }
    }
    // Deliver a maximal contiguous verified subrange. The driver owns
    // the destination exclusively until completion. The immutable borrow
    // cannot escape the pin or outlive the request.
    fn extent(
        &mut self,
        index: usize,
        limit: usize,
        decoded_only: bool,
        visit: impl FnOnce(&[u8]),
    ) -> usize {
        let now = self.epoch();
        let mut limit = limit.min(self.drive.max_read() / PAGE);
        assert!(limit > 0);
        if let Some((held, previous)) = self.staged {
            if held == index {
                self.revisit(previous);
                self.staged = Some((held, now));
                visit(&self.staging);
                return 1;
            }
            if held > index {
                limit = limit.min(held - index);
            }
        }
        if let Some(run) = self.arena.hit(index, limit) {
            for j in 0..run.count {
                let (_, previous) = self.arena.source(index + j, now).unwrap();
                self.revisit(previous);
            }
            // SAFETY: hit only returns initialized contiguous slots owned
            // by this arena. Nothing allocates before the pin.
            unsafe {
                virt::extent(&mut self.drive, run.slot, run.count, None, visit);
            }
            return run.count;
        }
        let offset = BASE.load(Ordering::Relaxed) + PAGE * index;
        if !decoded_only {
            if let Some(run) = self.arena.reserve(index, limit) {
                let count = run.count;
                let start = ticks();
                // SAFETY: reserve removed any displaced address. The arena
                // cannot select this region again during the exclusive borrow.
                unsafe {
                    virt::extent(&mut self.drive, run.slot, count, Some(offset), |data| {
                        self.receipt.verify(&mut self.price, start, index, data);
                        visit(data);
                    });
                }
                self.arena.publish(index, run, now);
                self.receipt.installed += count;
                return count;
            }
            // Leave the final boundary page in the independent staging
            // slot for the next operand. Interior runs can borrow an
            // economically justified contiguous span of physical RAM.
            if let Some(run) = self.arena.transient(index, limit - 1, &self.price) {
                let start = ticks();
                // SAFETY: transient excluded the entire span from all
                // live slot lookups before this DMA. Nothing escapes.
                unsafe {
                    virt::extent(&mut self.drive, run.slot, run.count, Some(offset), |data| {
                        self.receipt.verify(&mut self.price, start, index, data);
                        visit(data);
                    });
                }
                self.receipt.overflow += run.count;
                return run.count;
            }
            self.receipt.overflow += 1;
        } else {
            self.receipt.covered += 1;
        }
        // A transient page is the destination for data with no persistent
        // raw owner. It is consumed in place and never copied into the arena.
        self.staged = None;
        let start = ticks();
        self.drive.read(offset, &mut self.staging);
        self.receipt
            .verify(&mut self.price, start, index, &self.staging);
        self.staged = Some((index, now));
        visit(&self.staging);
        1
    }
    fn read_range(
        &mut self,
        disk: usize,
        offset: usize,
        len: usize,
        parameter: bool,
        mut visit: impl FnMut(&[u8]),
    ) {
        assert!(disk == 0 && offset <= WEIGHT_BYTES && len <= WEIGHT_BYTES - offset);
        self.receipt.bytes += len;
        let end = offset + len;
        let mut at = offset;
        while at < end {
            let index = at / PAGE;
            let skip = at % PAGE;
            let limit = if parameter {
                1
            } else {
                end.div_ceil(PAGE) - index
            };
            let decoded_only = parameter && skip == 0 && end - at >= PAGE;
            let count = self.extent(index, limit, decoded_only, |data| {
                let part = &data[skip..];
                visit(&part[..part.len().min(end - at)]);
            });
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
        mut consume: impl FnMut(&[u8]),
    ) {
        let len = stride.checked_mul(count).unwrap();
        let mut split = crate::strips::Rows::new(stride, core::mem::take(&mut self.scratch));
        self.read_range(disk, offset, len, false, |data| {
            split.push(data, &mut consume)
        });
        let (copied, scratch) = split.finish();
        self.scratch = scratch;
        self.receipt.stitched += copied;
    }
    pub fn fetch(&mut self, disk: usize, offset: usize, out: &mut [u8], parameter: bool) {
        let mut written = 0;
        self.read_range(disk, offset, out.len(), parameter, |data| {
            out[written..][..data.len()].copy_from_slice(data);
            written += data.len();
        });
        assert_eq!(written, out.len());
    }
    pub fn report_extents(&self) {
        let r = &self.receipt;
        report!("WORKSPACE transient_pages {}", self.arena.workspace());
        assert_eq!(r.installed + r.covered + r.overflow, r.fills);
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
