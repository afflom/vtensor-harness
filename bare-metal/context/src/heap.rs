//! GlobalAlloc and scoped DMA bindings for the admitted interval partition.
//! Only the primary executes allocation. Workers borrow already-owned spans.
use super::platform::{self, Partition};
use core::alloc::{GlobalAlloc, Layout};
struct Heap;
static mut SPACE: Partition = Partition::empty();
#[cfg_attr(not(test), global_allocator)]
static HEAP: Heap = Heap;

pub unsafe fn init(first: usize, end: usize) {
    SPACE = Partition::open(first, end);
}

#[allow(dead_code)]
pub fn track_pages(bytes: usize) {
    assert!(super::team::owner());
    unsafe { (*(&raw mut SPACE)).track(bytes) }
}

#[allow(dead_code)]
pub fn metrics() -> [usize; 8] {
    assert!(super::team::owner());
    unsafe { (*(&raw const SPACE)).metrics() }
}

#[allow(dead_code)]
pub fn pending() -> usize {
    assert!(super::team::owner());
    unsafe { (*(&raw const SPACE)).pending() }
}

/// All workers must have joined. The directory must have revoked overwritten
/// identities under the old boundary before publishing the new capacity.
#[allow(dead_code)]
pub unsafe fn settle() {
    assert!(super::team::owner());
    (*(&raw mut SPACE)).settle()
}

unsafe impl GlobalAlloc for Heap {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        if !super::team::owner() {
            return core::ptr::null_mut();
        }
        let pool = &mut *(&raw mut SPACE);
        pool.acquire(layout.align(), layout.size())
            .unwrap_or_else(|| pool.refuse()) as *mut u8
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        assert!(super::team::owner());
        (*(&raw mut SPACE)).retire(ptr as usize, layout.size());
    }
}

#[allow(dead_code)]
pub fn page_capacity(bytes: usize) -> usize {
    assert!(super::team::owner());
    unsafe { platform::capacity(bytes, SPACE.published, SPACE.end) }
}

/// No reference into SPACE crosses a borrow. Nested consumers may allocate
/// below the pinned interval. The caller must join borrowers before return.
#[allow(dead_code)]
pub unsafe fn pinned(bytes: usize, slot: usize, count: usize, call: impl FnOnce(*mut u8, usize)) {
    assert!(super::team::owner());
    struct Bound(usize);
    impl Drop for Bound {
        fn drop(&mut self) {
            unsafe { SPACE.end = self.0 }
        }
    }
    let saved = Bound(SPACE.end);
    let (address, len) = platform::lease(bytes, SPACE.published, saved.0, slot, count);
    SPACE.end = address;
    call(address as *mut u8, len);
}

#[cfg(test)]
pub fn allocator() -> &'static impl GlobalAlloc {
    &HEAP
}

/// Caller must establish the immutable mapping at the limit of private RAM.
#[cfg(target_os = "none")]
pub unsafe fn rom(len: usize) -> &'static [u8] {
    assert!(super::team::owner() && SPACE.page != 0);
    SPACE.limit.checked_add(len).expect("projection address");
    core::slice::from_raw_parts(SPACE.limit as *const u8, len)
}
