extern crate alloc;
#[path = "../src/arena.rs"]
mod arena;
use arena::{Arena, Epoch};
const PAGE: usize = 13;
mod virt {
    use super::PAGE;
    use std::cell::{Cell, RefCell};
    thread_local! {
        pub static CAP:Cell<usize>=const{Cell::new(0)};
        static RAM:RefCell<Vec<[u8;PAGE]>>=const{RefCell::new(Vec::new())};
    }
    pub fn init(n: usize) {
        CAP.set(n);
        RAM.with(|m| m.borrow_mut().resize(n, [0; PAGE]))
    }
    pub fn page_capacity(_: usize) -> usize {
        CAP.get()
    }
    pub unsafe fn page_pointer(i: usize, _: usize) -> *mut u8 {
        assert!(i < CAP.get());
        RAM.with(|m| m.borrow_mut()[i].as_mut_ptr())
    }
}
fn get(a: &mut Arena, index: usize) -> bool {
    if let Some((slot, _)) = a.source(index, Epoch::default()) {
        let got = unsafe { std::slice::from_raw_parts(virt::page_pointer(slot, PAGE), PAGE) };
        assert_eq!(got, [index as u8; PAGE]);
        true
    } else {
        false
    }
}
fn install(a: &mut Arena, index: usize) {
    if !get(a, index) {
        if let Some(extent) = a.reserve(index, 1) {
            unsafe {
                std::ptr::write_bytes(virt::page_pointer(extent.slot, PAGE), index as u8, PAGE);
            }
            a.publish(index, extent, Epoch::default());
        }
    }
}
#[test]
fn stationary_capacity_agrees_with_exhaustive_ranking() {
    const N: usize = 17;
    for cap in 0..=N {
        virt::init(cap);
        let mut a = Arena::new(N, cap);
        let mut hits = [0; N];
        for i in 0..300 {
            let start = (i * 7 + i * i) % (PAGE * N);
            let bytes = (i * 3) % (N * PAGE - start) + 1;
            let consumers = i % N + 1;
            a.demand(start, bytes, consumers);
            for byte in start..start + bytes {
                hits[byte / PAGE] += consumers
            }
            for j in start / PAGE..=(start + bytes - 1) / PAGE {
                install(&mut a, j)
            }
            let mut want = hits;
            want.sort_unstable_by(|a, b| b.cmp(a));
            let actual: usize = (0..N).filter(|&j| get(&mut a, j)).map(|j| hits[j]).sum();
            assert_eq!(actual, want[..cap].iter().sum::<usize>());
            assert!(a.inventory_len() <= cap);
        }
    }
}
#[test]
fn shrinking_guest_never_uses_reclaimed_slots() {
    virt::init(8);
    let mut a = Arena::new(30, 8);
    for i in 0..8 {
        a.demand(i * PAGE, PAGE, i + 1);
        install(&mut a, i)
    }
    for cap in (0..8).rev() {
        virt::CAP.set(cap);
        let j = 16 - cap;
        a.demand(j * PAGE, PAGE, j + 1);
        install(&mut a, j);
        assert_eq!((0..30).filter(|&i| get(&mut a, i)).count(), cap);
        assert_eq!(get(&mut a, j), cap != 0);
    }
}
#[test]
fn repeated_input_does_not_reset_the_page_directory() {
    virt::init(1);
    let mut a = Arena::new(2, 1);
    assert!(a.visit(0, 1));
    assert!(!a.visit(0, 1));
    install(&mut a, 0);
    assert!(a.visit(0, 2));
    assert!(get(&mut a, 0));
}

#[test]
fn extent_is_invisible_until_publication_and_stops_at_a_hit() {
    virt::init(9);
    let mut a = Arena::new(12, 9);
    let first = a.reserve(4, 3).unwrap();
    assert_eq!(first.count, 3);
    for i in 4..7 {
        assert!(a.hit(i, 1).is_none());
    }
    a.publish(4, first, Epoch::default());
    let before = a.reserve(1, 9).unwrap();
    assert_eq!(before.count, 3);
    a.publish(1, before, Epoch::default());
    // The two reservations now form a single contiguous verified hit.
    assert_eq!(a.hit(1, 8).unwrap().count, 6);
    assert_eq!(a.hit(4, 2).unwrap().count, 2);
    let last = a.reserve(7, 5).unwrap();
    assert_eq!(last.count, 3);
    a.publish(7, last, Epoch::default());
    virt::CAP.set(8);
    assert!(a.hit(7, 1).is_none());
    assert_eq!(a.hit(8, 3).unwrap().count, 2);
}

#[test]
fn victim_cannot_be_read_while_replaced() {
    virt::init(1);
    let mut a = Arena::new(2, 1);
    a.demand(0, PAGE, 1);
    install(&mut a, 0);
    a.demand(PAGE, PAGE, 2);
    let incoming = a.reserve(1, 1).unwrap();
    assert!(a.hit(0, 1).is_none());
    assert!(a.hit(1, 1).is_none());
    a.publish(1, incoming, Epoch::default());
    assert!(a.hit(1, 1).is_some());
}

#[test]
fn measured_width_matches_exhaustive_pricing() {
    for (issue, unit, check) in [(1u64, 3u64, 11u64), (100, 1, 0), (0, 7, 5), (9, 7, 0)] {
        let mut c = arena::Costs::default();
        c.observe(1, issue + unit, check);
        c.observe(4, issue + unit * 4, check * 4);
        for n in 1..=100usize {
            for physical in [1, 7, 31, 101] {
                for held in 0..=physical.min(7) {
                    let existing = held.min(n);
                    let start = existing.max(1);
                    let cost = |&k: &usize| {
                        let restore = if k == start {
                            0
                        } else {
                            (k - existing) as u64 * (issue + unit + check)
                        };
                        n.div_ceil(k) as u64 * issue + restore
                    };
                    let best = (start..=physical.min(n)).min_by_key(cost).unwrap();
                    assert_eq!(c.width(n, held, physical), best);
                }
            }
        }
    }
}
#[test]
fn transient_lease_never_aliases_a_live_or_reclaimed_slot() {
    virt::init(16);
    let mut a = Arena::new(100, 16);
    for i in 0..16 {
        a.demand(i * PAGE, PAGE, 1);
        install(&mut a, i);
    }
    let mut c = arena::Costs::default();
    c.observe(1, 10, 0);
    c.observe(8, 10, 0);
    assert!(a.reserve(16, 64).is_none());
    let r = a.transient(16, 64, &c).unwrap();
    assert_eq!(r.count, 8);
    assert_eq!(a.capacity(), 8);
    for i in 0..16 {
        assert_eq!(get(&mut a, i), i < 8);
    }
    virt::CAP.set(10);
    assert_eq!(a.workspace(), 2);
    assert_eq!(a.capacity(), 8);
    a.demand(22 * PAGE, PAGE, 2);
    assert!(a.reserve(16, 64).is_none());
    assert!(a.transient(16, 64, &c).unwrap().count <= 6);
    virt::CAP.set(3);
    assert_eq!(a.workspace(), 0);
    for i in 0..16 {
        assert_eq!(get(&mut a, i), i < 3);
    }
}

#[test]
fn verification_savings_change_the_extent_choice() {
    let mut serial = arena::Costs::default();
    let mut concurrent = arena::Costs::default();
    // Identical linear I/O, with and without parallel verification.
    for costs in [&mut serial, &mut concurrent] {
        costs.observe(1, 5, 8);
    }
    serial.observe(4, 20, 32);
    concurrent.observe(4, 20, 8);
    assert_eq!(serial.width(64, 0, 64), 1);
    assert!(concurrent.width(64, 0, 64) > 1);
    // If batch overhead consumes all savings, preserve the resident set.
    concurrent.observe(4, 44, 32);
    assert_eq!(concurrent.width(64, 0, 64), 1);
}
