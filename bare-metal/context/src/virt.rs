//! QEMU virt board. MMU off, identity DMA, interrupt-driven split queues.

use alloc::{vec, vec::Vec};
use core::{
    arch::asm,
    ptr::{read_volatile as load, write_volatile as store},
};
fn get(base: usize, r: usize) -> u32 {
    unsafe { load((base + r) as *const u32) }
}
fn set(base: usize, r: usize, v: u32) {
    unsafe { store((base + r) as *mut u32, v) }
}
include!("../.local/system/device.rs");
fn fence() {
    unsafe { asm!("dmb sy", options(nostack, preserves_flags)) }
}
#[repr(C, align(16))]
#[derive(Clone, Copy, Default)]
struct Desc {
    addr: u64,
    len: u32,
    flags: u16,
    next: u16,
}
#[derive(Clone, Copy, Default)]
struct Request {
    header: [u64; 2],
    status: u8,
    expected: u32,
}
struct Ring {
    desc: Vec<Desc>,
    avail: Vec<u16>,
    used: Vec<u32>,
    requests: Vec<Request>,
}
impl Ring {
    fn new(max: usize) -> Self {
        // Virtio split rings use power-of-two sizes and 16-bit wrapping
        // indices. No two outstanding entries may alias across a wrap.
        let n = max
            .min(1 << (u16::BITS - 1))
            .checked_ilog2()
            .map(|k| 1usize << k)
            .unwrap();
        assert!(n >= CHAIN);
        Self {
            desc: vec![Desc::default(); n],
            avail: vec![0; 2 + n],
            used: vec![0; 1 + 2 * n],
            requests: vec![Request::default(); n / CHAIN],
        }
    }
}
pub struct Drive {
    base: usize,
    irq: u32,
    queue: Ring,
    submitted: u16,
    writable: bool,
    bytes: usize,
    max_data: usize,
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
        let (q, max_data) = activate(base, irq, trigger, writable);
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
        unsafe { self.transfer(offset, buf.as_mut_ptr(), buf.len(), false) }
    }
    // The destination is exclusive and may be uninitialized until the
    // interrupt, exact used length and status have all been checked.
    pub unsafe fn receive(&mut self, offset: usize, ptr: *mut u8, len: usize) {
        self.transfer(offset, ptr, len, false)
    }
    pub fn write(&mut self, offset: usize, buf: &mut [u8]) {
        assert!(self.writable);
        unsafe { self.transfer(offset, buf.as_mut_ptr(), buf.len(), true) }
    }
    pub fn parallel_reads(&self) -> usize {
        self.queue.requests.len()
    }
    unsafe fn transfer(&mut self, offset: usize, ptr: *mut u8, len: usize, write: bool) {
        self.submit(1, write, |_| (offset, ptr, len))
    }
    // Caller owns the entire packed destination until every chain settles.
    pub unsafe fn gather(&mut self, base: usize, ptr: *mut u8, parts: &[crate::arena::Span]) {
        self.submit(parts.len(), false, |i| {
            let part = &parts[i];
            (
                base + part.first * super::PAGE,
                ptr.add(part.offset * super::PAGE),
                part.count * super::PAGE,
            )
        });
    }
    unsafe fn submit(
        &mut self,
        count: usize,
        write: bool,
        mut part: impl FnMut(usize) -> (usize, *mut u8, usize),
    ) {
        assert!(count != 0 && count <= self.parallel_reads());
        let q = &mut self.queue;
        let n = q.desc.len();
        for j in 0..count {
            let (offset, ptr, len) = part(j);
            assert!(len <= self.max_data && offset.checked_add(len).unwrap() <= self.bytes);
            assert_eq!(offset % super::context::SECTOR, 0);
            assert_eq!(len % super::context::SECTOR, 0);
            let head = j * CHAIN;
            describe(
                &mut q.desc,
                &mut q.requests[j],
                head,
                offset,
                ptr,
                len,
                write,
            );
            q.avail[2 + (self.submitted as usize + j) % n] = head as u16;
        }
        let mut consumed = self.submitted;
        self.submitted = self.submitted.wrapping_add(count as u16);
        fence();
        store(&mut q.avail[1], self.submitted);
        fence();
        notify(self.base);
        // Interrupts can be coalesced and device completion order is free.
        // Each head must settle exactly once before the region is readable.
        while consumed != self.submitted {
            crate::irq::wait(self.irq, || acknowledge(self.base));
            fence();
            let done = (load(&q.used[0]) >> 16) as u16;
            assert!(done.wrapping_sub(consumed) <= self.submitted.wrapping_sub(consumed));
            fence();
            while consumed != done {
                let slot = consumed as usize % n;
                let head = load(&q.used[1 + slot * 2]) as usize;
                assert!(head % CHAIN == 0 && head / CHAIN < count);
                let req = &mut q.requests[head / CHAIN];
                assert_ne!(req.expected, 0, "duplicate completion");
                assert_eq!(load(&req.status), SUCCESS);
                assert_eq!(load(&q.used[2 + slot * 2]), req.expected);
                req.expected = 0;
                consumed = consumed.wrapping_add(1);
            }
        }
        fence();
    }
}
pub use super::heap::page_capacity;
pub use super::heap::pinned;
