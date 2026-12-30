// Exercise the actual boot allocator over private aligned host memory.
// One test owns its mutable statics for the lifetime of this process.
mod team {
    pub fn owner() -> bool {
        true
    }
}
#[allow(dead_code)]
#[path = "../.local/system/platform.rs"]
mod platform;
#[path = "../src/heap.rs"]
mod heap;

#[test]
fn release_and_reuse() {
    use std::alloc::{GlobalAlloc, Layout};
    const PAGE: usize = 256;
    let mut memory = vec![0usize; PAGE * 128];
    let base = memory.as_mut_ptr() as usize;
    let end = base + std::mem::size_of_val(memory.as_slice()) - 3;
    unsafe {
        heap::init(base + 1, end);
        let allocator = heap::allocator();
        let old_layout = Layout::from_size_align(13, 8).unwrap();
        let old = allocator.alloc(old_layout);
        heap::track_pages(PAGE);
        allocator.dealloc(old, old_layout);
        let capacity = || heap::page_capacity(PAGE);
        let initial = capacity();
        let mut seed = 1u32;
        let mut live = Vec::new();
        for cycle in 0..128 {
            for _ in 0..64 {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                let size = 1 + (seed as usize % 1536);
                let align = 1 << ((seed >> 20) % 11);
                let layout = Layout::from_size_align(size, align).unwrap();
                let addr = allocator.alloc(layout);
                if addr.is_null() {
                    break;
                }
                assert_eq!(addr as usize % align, 0);
                let byte = seed as u8;
                addr.write_bytes(byte, size);
                live.push((addr, layout, byte));
            }
            live.retain(|&(addr, layout, byte)| {
                let keep = cycle % 4 != 3 && byte % 5 == 0;
                if !keep {
                    allocator.dealloc(addr, layout)
                }
                keep
            });
            let before = capacity();
            let mut revoked = false;
            let returned = heap::release_tail(|| {
                assert_eq!(capacity(), before);
                revoked = true;
            });
            assert_eq!(revoked, returned != 0);
            assert_eq!(capacity(), before + returned);
            if live.is_empty() {
                assert_eq!(capacity(), initial);
            }
            assert_eq!(heap::release_tail(|| panic!("double release")), 0);
            if capacity() > 0 {
                heap::pinned(PAGE, capacity() - 1, capacity(), |p, n| {
                    p.write_bytes(0xa5, n);
                    // A previously freed block below the pin is legal.
                    let layout = Layout::from_size_align(n, 1).unwrap();
                    let scratch = allocator.alloc(layout);
                    if !scratch.is_null() {
                        assert!(scratch as usize + n <= p as usize);
                        allocator.dealloc(scratch, layout);
                    }
                });
            }
            for &(addr, layout, byte) in &live {
                assert!(std::slice::from_raw_parts(addr, layout.size())
                    .iter()
                    .all(|&v| v == byte));
            }
        }
    }
}
