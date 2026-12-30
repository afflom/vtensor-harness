//! Allocation belongs to the boot core. Workers borrow pinned storage.
use core::alloc::{GlobalAlloc, Layout};
// No interrupts or secondary processors use the heap. Released blocks are
// linked in their own storage, and may be reused by later layers and tokens.
struct Heap;
static mut NEXT: usize = 0;
static mut END: usize = 0;
static mut FREE: [usize; usize::BITS as usize] = [0; usize::BITS as usize];
#[cfg_attr(not(test), global_allocator)]
static HEAP: Heap = Heap;
pub unsafe fn init(first: usize, end: usize) {
    NEXT = first;
    END = end;
}
// The boot core alone changes ownership. Count allocation *ends* so even a
// multi-page allocation needs one update. Above the last nonzero counter
// every whole page is free, including any alignment gaps. The model supplies
// its physical page size. Diskless guests need no directory.
static mut LEDGER: usize = 0;
static mut FLOOR: usize = 0;
static mut SHIFT: u32 = 0;
static mut LIMIT: usize = 0;

#[allow(dead_code)]
pub fn track_pages(bytes: usize) {
    assert!(super::team::owner() && bytes.is_power_of_two() && bytes >= size_of::<usize>());
    unsafe {
        assert!(LEDGER == 0 && END > NEXT);
        let base = NEXT.next_multiple_of(size_of::<usize>());
        let count = END.div_ceil(bytes) - base / bytes;
        let length = count.checked_mul(size_of::<usize>()).unwrap();
        let floor = base.checked_add(length).unwrap();
        assert!(floor <= END);
        core::ptr::write_bytes(base as *mut u8, 0, length);
        LEDGER = base;
        FLOOR = floor;
        SHIFT = bytes.trailing_zeros();
        LIMIT = END;
        NEXT = floor;
    }
}

unsafe fn counter(last: usize) -> *mut usize {
    (LEDGER as *mut usize).add((last >> SHIFT) - (LEDGER >> SHIFT))
}

unsafe fn acquired(a: usize, bytes: usize) -> *mut u8 {
    if LEDGER != 0 && a >= FLOOR {
        *counter(a + bytes - 1) += 1;
    }
    a as *mut u8
}

// Revoke old weight identities before increasing the visible capacity.
// The callback must not allocate or pin. All workers must have joined.
#[allow(dead_code)]
pub unsafe fn release_tail(revoke: impl FnOnce()) -> usize {
    assert!(super::team::owner() && LEDGER != 0 && LIMIT == END);
    let page = 1usize << SHIFT;
    let old = NEXT.div_ceil(page);
    let mut top = old;
    while top > FLOOR.div_ceil(page) && *counter((top << SHIFT) - 1) == 0 {
        top -= 1;
    }
    if top == old {
        return 0;
    }
    let cut = top << SHIFT;
    // Both class and page alignment are powers of two. A free block
    // cannot straddle the cut if it starts in the last live page. A
    // larger aligned block may straddle the floor only if allocated
    // before tracking, in which case it ends below the ledger.
    for k in 0..usize::BITS as usize {
        let mut link = &raw mut FREE[k];
        while *link != 0 {
            let addr = *link;
            if addr >= cut {
                *link = *(addr as *const usize);
            } else {
                assert!(addr + (1usize << k) <= cut);
                link = addr as *mut usize;
            }
        }
    }
    revoke();
    NEXT = cut;
    old - top
}

fn class(l: Layout) -> usize {
    l.size()
        .max(l.align())
        .max(size_of::<usize>())
        .next_power_of_two()
}
unsafe impl GlobalAlloc for Heap {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if !super::team::owner() {
            return core::ptr::null_mut();
        }
        let n = class(l);
        let k = n.ilog2() as usize;
        let a = FREE[k];
        if a != 0 {
            FREE[k] = (a as *const usize).read();
            return acquired(a, n);
        }
        let Some(a) = NEXT.checked_next_multiple_of(n) else {
            return core::ptr::null_mut();
        };
        if a > END || n > END - a {
            return core::ptr::null_mut();
        }
        NEXT = a + n;
        acquired(a, n)
    }
    unsafe fn dealloc(&self, a: *mut u8, l: Layout) {
        assert!(super::team::owner());
        let n = class(l);
        if LEDGER != 0 && a as usize >= FLOOR {
            *counter(a as usize + n - 1) -= 1;
        }
        let k = n.ilog2() as usize;
        a.cast::<usize>().write(FREE[k]);
        FREE[k] = a as usize
    }
}
// The heap grows upward. A page is reusable while its slot at the top
// of RAM is above the heap boundary. Only release_tail can lower it.
#[allow(dead_code)]
pub fn page_capacity(bytes: usize) -> usize {
    assert!(super::team::owner());
    unsafe { (END / bytes).saturating_sub(NEXT.div_ceil(bytes)) }
}
/// Caller owns these contiguous slots. No borrow escapes the callback.
#[allow(dead_code)]
pub unsafe fn pinned(bytes: usize, slot: usize, count: usize, call: impl FnOnce(*mut u8, usize)) {
    assert!(super::team::owner());
    assert!(slot < page_capacity(bytes) && count > 0 && count <= slot + 1);
    let saved = END;
    let ptr = ((saved / bytes - 1 - slot) * bytes) as *mut u8;
    END = ptr as usize;
    call(ptr, count * bytes);
    END = saved;
}

#[cfg(test)]
pub fn allocator() -> &'static impl GlobalAlloc {
    &HEAP
}

/// The loader and device tree agree on a sealed ROM immediately above
/// private RAM. LIMIT never moves when a heap lease temporarily lowers END.
/// Caller must establish the region's immutable geometry before boot.
#[cfg(target_os = "none")]
pub unsafe fn rom(len: usize) -> &'static [u8] {
    assert!(super::team::owner() && LIMIT != 0);
    LIMIT.checked_add(len).expect("projection address");
    core::slice::from_raw_parts(LIMIT as *const u8, len)
}
