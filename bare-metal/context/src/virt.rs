//! Single-core QEMU virt board. MMU off, identity DMA, polled split queues.

use alloc::boxed::Box;
use core::{
    alloc::{GlobalAlloc, Layout},
    arch::asm,
    ptr::{read_volatile as load, write_volatile as store},
};
// No interrupts or secondary processors use the heap. Released blocks are
// linked in their own storage, and may be reused by later layers and tokens.
struct Heap;
static mut NEXT: usize = 0;
static mut END: usize = 0;
static mut FREE: [usize; usize::BITS as usize] = [0; usize::BITS as usize];
#[global_allocator]
static HEAP: Heap = Heap;
pub unsafe fn init(first: usize, end: usize) {
    NEXT = first;
    END = end;
}
fn class(l: Layout) -> usize {
    l.size()
        .max(l.align())
        .max(size_of::<usize>())
        .next_power_of_two()
}
unsafe impl GlobalAlloc for Heap {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let n = class(l);
        let k = n.ilog2() as usize;
        let a = FREE[k];
        if a != 0 {
            FREE[k] = (a as *const usize).read();
            return a as *mut u8;
        }
        let a = NEXT.next_multiple_of(n);
        if a > END || n > END - a {
            return core::ptr::null_mut();
        }
        NEXT = a + n;
        a as *mut u8
    }
    unsafe fn dealloc(&self, a: *mut u8, l: Layout) {
        let k = class(l).ilog2() as usize;
        a.cast::<usize>().write(FREE[k]);
        FREE[k] = a as usize
    }
}
fn get(base: usize, r: usize) -> u32 {
    unsafe { load((base + r) as *const u32) }
}
fn set(base: usize, r: usize, v: u32) {
    unsafe { store((base + r) as *mut u32, v) }
}
fn fence() {
    unsafe { asm!("dmb sy", options(nostack, preserves_flags)) }
}
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Desc {
    addr: u64,
    len: u32,
    flags: u16,
    next: u16,
}
const N: usize = 4; // smallest split queue containing header, body and status
#[repr(C, align(4096))]
struct Ring {
    desc: [Desc; N],
    avail: [u16; 2 + N],
    used: [u32; 1 + 2 * N],
    header: [u64; 2],
    status: u8,
}
pub struct Drive {
    base: usize,
    queue: Box<Ring>,
    submitted: u16,
    writable: bool,
    bytes: usize,
    max_data: usize,
}
impl Drive {
    pub fn new(i: usize) -> Self {
        assert!(i <= 1);
        let writable = i == 1;
        let base = (0..32)
            .map(|b| 0xa000000 + b * 0x200)
            .find(|&a| {
                get(a, 0) == 0x74726976 && get(a, 4) == 2 && get(a, 8) == 2 && {
                    set(a, 0x14, 0);
                    ((get(a, 0x10) & (1 << 5)) == 0) == writable
                }
            })
            .expect("missing virtio storage role");
        let sectors = get(base, 0x100) as usize | ((get(base, 0x104) as usize) << 32);
        let bytes = sectors.checked_mul(super::context::SECTOR).unwrap();
        if !writable {
            assert_eq!(bytes, super::disk_size(0))
        }
        let mut q = Box::new(Ring {
            desc: [Desc::default(); N],
            avail: [0; 2 + N],
            used: [0; 1 + 2 * N],
            header: [0; 2],
            status: 0,
        });
        set(base, 0x70, 0);
        while get(base, 0x70) != 0 {
            core::hint::spin_loop()
        }
        set(base, 0x70, 1);
        set(base, 0x70, 3);
        // VIRTIO_BLK_F_SIZE_MAX describes a single data descriptor.
        // The used length also includes the status byte on reads.
        set(base, 0x14, 0);
        let size_feature = get(base, 0x10) & (1 << 1);
        let mut max_data = u32::MAX as usize - 1;
        if size_feature != 0 {
            let advertised = get(base, 0x108) as usize;
            if advertised > 0 {
                max_data = max_data.min(advertised);
            }
        }
        for (page, bits) in [
            (0, size_feature | if writable { 0 } else { 1 << 5 }),
            (1, 1),
        ] {
            set(base, 0x14, page);
            assert_eq!(get(base, 0x10) & bits, bits);
            set(base, 0x24, page);
            set(base, 0x20, bits);
        }
        set(base, 0x70, 11);
        assert_eq!(get(base, 0x70), 11);
        set(base, 0x30, 0);
        assert!(get(base, 0x34) >= N as u32);
        set(base, 0x38, N as u32);
        for (r, a) in [
            (0x80, q.desc.as_mut_ptr() as usize),
            (0x90, q.avail.as_mut_ptr() as usize),
            (0xa0, q.used.as_mut_ptr() as usize),
        ] {
            set(base, r, a as u32);
            set(base, r + 4, (a >> 32) as u32)
        }
        fence();
        set(base, 0x44, 1);
        set(base, 0x70, 15);
        report!("disk {} sectors {}", i, sectors);
        Self {
            base,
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
    pub fn write(&mut self, offset: usize, buf: &mut [u8]) {
        assert!(self.writable);
        unsafe { self.transfer(offset, buf.as_mut_ptr(), buf.len(), true) }
    }
    // The destination may be uninitialized until the device returns the
    // exact used length and success status. No Rust slice aliases the DMA.
    unsafe fn transfer(&mut self, offset: usize, ptr: *mut u8, len: usize, write: bool) {
        assert!(len <= self.max_data && offset.checked_add(len).unwrap() <= self.bytes);
        assert_eq!(offset % super::context::SECTOR, 0);
        assert_eq!(len % super::context::SECTOR, 0);
        let q = &mut *self.queue;
        q.header = [write as u64, (offset / super::context::SECTOR) as u64];
        q.status = 0xff;
        q.desc = [
            Desc {
                addr: q.header.as_ptr() as u64,
                len: 16,
                flags: 1,
                next: 1,
            },
            Desc {
                addr: ptr as u64,
                len: len as u32,
                flags: if write { 1 } else { 3 },
                next: 2,
            },
            Desc {
                addr: core::ptr::addr_of_mut!(q.status) as u64,
                len: 1,
                flags: 2,
                next: 0,
            },
            Desc::default(),
        ];
        let slot = self.submitted as usize % N;
        q.avail[2 + slot] = 0;
        self.submitted = self.submitted.wrapping_add(1);
        fence();
        unsafe { store(&mut q.avail[1], self.submitted) }
        fence();
        set(self.base, 0x50, 0);
        while (unsafe { load(&q.used[0]) } >> 16) as u16 != self.submitted {
            core::hint::spin_loop()
        }
        fence();
        set(self.base, 0x64, get(self.base, 0x60));
        assert_eq!(unsafe { load(&q.status) }, 0);
        assert_eq!(unsafe { load(&q.used[1 + slot * 2]) }, 0);
        assert_eq!(
            unsafe { load(&q.used[2 + slot * 2]) },
            if write { 1 } else { len as u32 + 1 }
        );
    }
}

// The heap grows upward. A page is reusable while its slot at the top
// of RAM is above the heap high-water mark. The mark never retreats.
#[allow(dead_code)]
pub fn page_capacity(bytes: usize) -> usize {
    unsafe { (END / bytes).saturating_sub(NEXT.div_ceil(bytes)) }
}
/// The caller must own the reserved range or supply a previously
/// verified live range. Pin it across DMA, verification and all consumers.
/// A failed transfer or validation halts the board before publication.
pub unsafe fn extent(
    drive: &mut Drive,
    slot: usize,
    count: usize,
    read: Option<usize>,
    call: impl FnOnce(&[u8]),
) {
    let bytes = super::PAGE;
    assert!(slot < page_capacity(bytes) && count > 0 && count <= slot + 1);
    let saved = END;
    let ptr = ((saved / bytes - 1 - slot) * bytes) as *mut u8;
    END = ptr as usize;
    let len = count * bytes;
    if let Some(offset) = read {
        drive.transfer(offset, ptr, len, false);
    }
    call(core::slice::from_raw_parts(ptr, len));
    END = saved;
}
