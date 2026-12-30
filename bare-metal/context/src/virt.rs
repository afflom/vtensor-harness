//! QEMU virt board. MMU off, identity DMA, interrupt-driven split queues.

use alloc::{vec, vec::Vec};
use core::ptr::{read_volatile as load, write_volatile as store};
fn get(base: usize, r: usize) -> u32 {
    unsafe { load((base + r) as *const u32) }
}
fn set(base: usize, r: usize, v: u32) {
    unsafe { store((base + r) as *mut u32, v) }
}
include!("../.local/system/device.rs");
fn fence() {
    unsafe { crate::platform::prism_dma() }
}
// A single transfer and an indexed gather expose the same borrowed span
// contract to the generated queue. The caller retains backing ownership.
enum Buffers<'a> {
    Single(usize, *mut u8, usize),
    Indexed(usize, *mut u8, &'a [crate::arena::Span]),
}
impl Buffers<'_> {
    fn len(&self) -> usize {
        match self {
            Self::Single(..) => 1,
            Self::Indexed(_, _, parts) => parts.len(),
        }
    }
    unsafe fn at(&self, ordinal: usize) -> (usize, *mut u8, usize) {
        match *self {
            Self::Single(offset, ptr, len) => {
                assert_eq!(ordinal, 0);
                (offset, ptr, len)
            }
            Self::Indexed(base, ptr, parts) => {
                let part = parts[ordinal];
                let bytes = |pages: usize| pages.checked_mul(super::PAGE).unwrap();
                (
                    base.checked_add(bytes(part.first)).unwrap(),
                    ptr.add(bytes(part.offset)),
                    bytes(part.count),
                )
            }
        }
    }
}
impl Drive {
    pub fn new(i: usize) -> Self {
        let size = match i {
            super::context::WEIGHTS_DRIVE => Some(super::disk_size(i)),
            super::context::CONTEXT_DRIVE => None,
            _ => panic!("unbound storage right"),
        };
        let writable = size.is_none();
        let mut ports = crate::irq::ports().filter_map(|(base, irq, trigger)| {
            probe(base, writable, size).map(|bytes| (base, irq, trigger, bytes))
        });
        let (base, irq, trigger, bytes) = ports.next().expect("missing virtio storage role");
        assert!(ports.next().is_none(), "ambiguous virtio storage role");
        let sectors = bytes / super::context::SECTOR;
        let (q, max_data, irq) = activate(base, irq, trigger, writable, bytes);
        report!(
            "disk {} sectors {}",
            if writable { "context" } else { "weights" },
            sectors
        );
        Self {
            base,
            irq,
            queue: q,
            submitted: 0,
            writable,
            bytes,
            max_data,
        }
    }
    pub fn capacity(&self) -> usize {
        self.bytes
    }
    pub fn max_read(&self) -> usize {
        self.max_data
    }
    pub fn read(&mut self, offset: usize, buf: &mut [u8]) {
        unsafe { self.submit(Buffers::Single(offset, buf.as_mut_ptr(), buf.len()), false) }
    }
    // The destination is exclusive and may be uninitialized until the
    // interrupt, exact used length and status have all been checked.
    pub unsafe fn receive(&mut self, offset: usize, ptr: *mut u8, len: usize) {
        self.submit(Buffers::Single(offset, ptr, len), false)
    }
    pub fn write(&mut self, offset: usize, buf: &mut [u8]) {
        assert!(self.writable);
        unsafe { self.submit(Buffers::Single(offset, buf.as_mut_ptr(), buf.len()), true) }
    }
    pub fn parallel_reads(&self) -> usize {
        self.queue.requests.len()
    }
    // Caller owns the entire packed destination until every chain settles.
    pub unsafe fn gather(&mut self, base: usize, ptr: *mut u8, parts: &[crate::arena::Span]) {
        self.submit(Buffers::Indexed(base, ptr, parts), false)
    }
}
pub use super::heap::page_capacity;
pub use super::heap::pinned;
