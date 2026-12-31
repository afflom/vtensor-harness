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

#[test]
fn overlapping_bindings_publish_once_and_never_expose_unread_slots() {
    virt::init(7);
    let mut a = Arena::new(14, 7);
    // Linker coalesces overlapping spans into [2,7).
    assert_eq!(a.assign(2, 5).unwrap().count, 5);
    assert_eq!(a.inventory_len(), 0);
    for page in 2..7 {
        assert!(a.hit(page, 1).is_none());
        assert!(a.source(page, Epoch::default()).is_none());
    }
    // A confirmed later extent must split the earlier transfer.
    let second = a.reserve(4, 5).unwrap();
    assert_eq!(second.count, 3);
    assert!(a.shared_slot(second.slot));
    a.publish(4, second, Epoch::default());
    let first = a.reserve(2, 7).unwrap();
    assert_eq!(first.count, 2);
    assert!(a.hit(2, 5).is_none());
    a.publish(2, first, Epoch::default());
    assert_eq!(a.hit(2, 7).unwrap().count, 5);
    assert_eq!(a.shared_len(), 5);
    assert_eq!(a.inventory_len(), 5);
    let route = a.reserve(0, 9).unwrap();
    assert_eq!(route.count, 2);
    assert!(!a.shared_slot(route.slot));
    a.publish(0, route, Epoch::default());
    a.demand(9 * PAGE, PAGE, 1);
    install(&mut a, 9);
    assert_eq!(a.hit(2, 7).unwrap().count, 5);
    assert_eq!(a.inventory_len(), 7);
    virt::CAP.set(3);
    assert_eq!(a.inventory_len(), 3);
    assert!(a.hit(2, 5).is_none());
    assert_eq!(a.hit(4, 5).unwrap().count, 3);
    assert!(a.source(9, Epoch::default()).is_none());
}

#[test]
fn assignment_obeys_capacity_and_published_addresses_are_independent_of_fill_order() {
    for cap in 0..=9 {
        virt::init(cap);

        let mut a = Arena::new(10, cap);
        let mut b = Arena::new(10, cap);
        for dir in [&mut a, &mut b] {
            dir.assign(6, 3);
            dir.assign(1, 2);
        }
        for i in [1, 2, 6, 7, 8] {
            a.demand(i * PAGE, PAGE, 1);
            b.demand(i * PAGE, PAGE, 1);
            install(&mut a, i);
        }
        for i in [8, 7, 6, 2, 1] {
            install(&mut b, i);
        }
        assert_eq!(a.shared_len(), cap.min(5));
        for i in 0..10 {
            assert_eq!(get(&mut a, i), get(&mut b, i));
            assert_eq!(a.hit(i, 1), b.hit(i, 1));
        }
    }
}

#[test]
fn current_frontier_cannot_evict_its_own_future_operands() {
    virt::init(1);
    let mut a = Arena::new(3, 1);
    install(&mut a, 0);
    a.visit(0, 1);
    a.visit(1, 1);
    a.settle();
    for _ in 0..9 {
        a.visit(1, 2);
        assert!(a.reserve(1, 1).is_none());
    }
    a.visit(0, 2);
    a.settle();
    assert!(a.reserve(1, 1).is_none());
    assert!(get(&mut a, 0));
    // Another completed frontier used 1 but not 0.
    a.visit(1, 2);
    a.settle();
    install(&mut a, 1);
    assert!(get(&mut a, 1));
    assert!(!get(&mut a, 0));
}

#[test]
fn temporary_ownership_ends_at_overwrite_or_heap_growth() {
    virt::init(12);
    let mut a = Arena::new(50, 12);
    a.assign(0, 12);
    let mut price = arena::Costs::default();
    price.observe(1, 100, 0);
    price.observe(8, 100, 0);
    let first = a.transient(12, 36, &price).unwrap();
    let n = first.count;
    assert!(n > 1);
    assert!(a.borrow(12, n).is_none());
    a.retain(12, first, Epoch::default());
    assert_eq!(a.borrow(13, n).unwrap().0.count, n - 1);
    assert!(a.borrow(12 + n, 1).is_none());
    assert_eq!(a.borrow(12, 1).unwrap().0.slot, 11);
    virt::CAP.set(11);
    assert!(a.borrow(12, 1).is_none());
    assert_eq!(a.borrow(13, n).unwrap().0.slot, 10);
    let next = a.transient(32, 18, &price).unwrap();
    assert!(a.borrow(13, 1).is_none());
    a.retain(32, next, Epoch::default());
    assert!(a.borrow(32, 1).is_some());
}

#[test]
fn prefix_price_matches_all_complete_partitions() {
    // Independent contiguous cuts, including adjacent pieces that cannot
    // coalesce because each descriptor is an independently claimed span.
    for pages in 1..=10usize {
        for cuts in 0..1usize << (pages - 1) {
            let mut parts = Vec::new();
            let mut offset = 0;
            for end in 1..=pages {
                if end == pages || cuts & (1 << (end - 1)) != 0 {
                    parts.push(arena::Span {
                        first: offset + parts.len(),
                        count: end - offset,
                        offset,
                    });
                    offset = end;
                }
            }
            for evidence in [
                None,
                Some((7, 0)),
                Some((11, 5)),
                Some((33, 20)),
                Some((7, 7)),
            ] {
                let mut c = arena::Costs::default();
                if let Some((restore, saving)) = evidence {
                    c.observe(1, restore, 0);
                    c.observe(pages + 1, restore + pages as u64 * (restore - saving), 0);
                }
                for cap in 0..=pages {
                    for held in 0..=cap {
                        let mut best = None;
                        let mut covered = 0;
                        for k in 0..=parts.len() {
                            if k > 0 {
                                covered += parts[k - 1].count;
                            }
                            if k == 1 || covered > cap {
                                continue;
                            }
                            let lost = covered.saturating_sub(held);
                            if lost > 0 && evidence.is_none() {
                                continue;
                            }
                            let mut issues = usize::from(k != 0);
                            let width = covered.max(held).max(1);
                            for part in &parts[k..] {
                                issues += (0..part.count).step_by(width).count();
                            }
                            let ticks = evidence.map(|(r, s)| lost as u64 * r + issues as u64 * s);
                            let rank = (ticks, lost, issues, k);
                            if best.is_none_or(|b| rank < b) {
                                best = Some(rank);
                            }
                        }
                        assert_eq!(c.prefix(&parts, held, cap), best.unwrap().3);
                    }
                }
            }
        }
    }
}

#[test]
fn undisclosed_capacity_and_demand() {
    let c = arena::Costs::default();
    assert_eq!(c.width(10, 0, 0), 0);
    assert_eq!(c.width(0, 4, 9), 0);
    assert_eq!(c.width(10, 4, 8), 4);
    assert_eq!(c.width(10, 0, 8), 1);
}

#[test]
fn product_must_pay_for_displaced_storage() {
    let mut costs = arena::Costs::default();
    assert!(!costs.worth(PAGE, 100));
    costs.observe(1, 6, 4);
    costs.observe(3, 14, 6);
    assert!(!costs.worth(4 * PAGE, 30));
    assert!(costs.worth(4 * PAGE, 31));
    assert!(!costs.worth(8 * PAGE, 31));
}

#[test]
fn returning_poisoned_pages_preserves_only_untouched_owners() {
    for keep in 0..=9 {
        virt::init(9);
        let mut a = Arena::new(24, 9);
        a.assign(0, 3);
        for page in 0..9 {
            install(&mut a, page);
        }
        let slots = (0..9)
            .map(|i| a.hit(i, 1).unwrap().slot)
            .collect::<Vec<_>>();
        for slot in keep..9 {
            unsafe { virt::page_pointer(slot, PAGE).write_bytes(0xff, PAGE) }
        }
        virt::CAP.set(keep);
        a.revoke_tail();
        virt::CAP.set(9);
        assert_eq!(a.inventory_len(), keep);
        for (page, slot) in slots.iter().enumerate() {
            assert_eq!(get(&mut a, page), *slot < keep);
        }
        for page in 0..9 {
            install(&mut a, page);
            assert!(get(&mut a, page));
        }
        // Force every routed slot to be displaced after its number is reused.
        for page in 9..15 {
            a.demand(page * PAGE, PAGE, 1);
            install(&mut a, page);
        }
        assert_eq!(a.inventory_len(), 9);
        for page in 0..15 {
            assert_eq!(get(&mut a, page), !(3..9).contains(&page));
        }
    }
}

#[test]
fn retired_transfer_is_not_a_verified_hit_on_regrowth() {
    virt::init(16);
    let mut a = Arena::new(96, 16);
    for page in 0..16 {
        install(&mut a, page);
    }
    let mut price = arena::Costs::default();
    price.observe(1, 10, 0);
    price.observe(8, 10, 0);
    assert!(a.reserve(16, 64).is_none());
    let run = a.transient(16, 64, &price).unwrap();
    let keep = a.capacity();
    a.retain(16, run, Epoch::default());
    assert!(a.borrow(16, 1).is_some());
    a.revoke_tail();
    assert!(a.borrow(16, 1).is_none());
    assert_eq!(a.capacity(), 16);
    for i in 0..16 {
        assert_eq!(get(&mut a, i), i < keep);
    }
    let replacement = a.reserve(16, 64).unwrap();
    assert_eq!(replacement.count, 16 - keep);
    assert!(a.hit(16, 1).is_none());
    a.publish(16, replacement, Epoch::default());
    assert_eq!(a.hit(16, 64).unwrap().count, 16 - keep);
}

#[test]
fn only_touched_words_are_settled_and_reused() {
    let bits = usize::BITS as usize;
    virt::init(7);
    let end = bits * 4096;
    let mut a = Arena::new(end + 1, 7);
    a.assign(0, 1);
    for request in 1..=5 {
        assert!(a.visit(0, request));
        assert_eq!(a.dirty_words(), (1, 0));
        for (i, page) in [1, bits - 1, bits, end].into_iter().enumerate() {
            assert!(a.visit(page, request));
            assert!(!a.visit(page, request));
            let n = [1, 1, 2, 3][i];
            assert_eq!(a.dirty_words(), (n, n));
        }
        a.settle();
        assert_eq!(a.dirty_words(), (3, 0));
        assert!(!a.visit(end, request));
        assert_eq!(a.dirty_words(), (3, 1));
        a.settle();
        a.settle();
        assert_eq!(a.dirty_words(), (3, 0));
    }
}

#[test]
fn device_boundaries_require_exactly_the_minimum_read_count() {
    use arena::Delivery;
    for pages in 1..=127 {
        for bytes in PAGE..=(pages + 1) * PAGE {
            let mut delivery = Delivery::new(pages, bytes);
            let minimum = pages.div_ceil(bytes / PAGE);
            assert_eq!(delivery.len(), minimum);
            let mut total = 0;
            for left in (0..minimum).rev() {
                let n = delivery.next().unwrap();
                assert!(n > 0 && n * PAGE <= bytes);
                assert_eq!(delivery.len(), left);
                total += n;
            }
            assert_eq!(total, pages);
            assert_eq!(delivery.next(), None);
        }
    }
}

#[test]
#[should_panic]
fn device_must_accommodate_one_verifiable_unit() {
    let _ = arena::Delivery::new(1, PAGE - 1);
}

#[test]
fn contiguous_claim_updates_only_the_proven_live_epochs() {
    virt::init(12);
    let mut arena = Arena::new(18, 12);
    let initial = Epoch {
        request: 1,
        position: 2,
    };
    let updated = Epoch {
        request: 2,
        position: 3,
    };
    let run = arena.reserve(3, 8).unwrap();
    assert!(arena.claim(3, 8).is_none());
    arena.publish(3, run, initial);
    let (claimed, epochs) = arena.claim(5, 3).unwrap();
    assert_eq!(claimed.count, 3);
    assert!(epochs.iter().all(|&epoch| epoch == initial));
    epochs.fill(updated);
    virt::CAP.set(6);
    assert!(arena.claim(4, 6).is_none());
    let (run, epochs) = arena.claim(5, 8).unwrap();
    assert_eq!(run.count, 6);
    for (i, &epoch) in epochs.iter().rev().enumerate() {
        assert!(epoch == if i < 3 { updated } else { initial });
    }
    arena.revoke_tail();
    virt::CAP.set(12);
    assert!(arena.claim(3, 8).is_none());
    assert_eq!(arena.claim(5, 8).unwrap().0.count, 6);
}

#[test]
fn mapped_ranges_neither_compete_for_ram_nor_create_placement_demand() {
    let bits = usize::BITS as usize;
    let n = 3 * bits + 1;
    virt::init(n);
    let mut arena = Arena::new(n, n);
    let mut seen = vec![false; n];
    for (start, end) in [
        (1, bits),
        (bits - 1, 2 * bits + 1),
        (0, n),
        (bits, n),
        (n - 1, n),
    ] {
        let expected = seen[start..end].iter().filter(|&&v| !v).count();
        assert_eq!(arena.mapped(start, end, 1), expected);
        seen[start..end].fill(true);
    }
    assert_eq!(arena.dirty_words(), (n.div_ceil(bits), 0));
    assert_eq!(arena.inventory_len(), 0);
    assert_eq!(arena.discretionary(), n * PAGE);
    arena.settle();
    assert_eq!(arena.mapped(0, n, 2), n);
    assert_eq!(arena.dirty_words().1, 0);
}

#[test]
fn grouped_delivery_is_exact_and_invisible_until_commit() {
    // Exhaust all overlapping selections around an existing hit and a
    // separately staged page, for each possible descriptor length.
    for mask in 1usize..1 << 7 {
        for max in 1..=7 {
            virt::init(9);
            let mut a = Arena::new(9, 9);
            install(&mut a, 3);
            let mut plan = Vec::new();
            let mut expected = std::collections::BTreeSet::new();
            for start in 0..7 {
                if mask >> start & 1 != 0 {
                    a.gaps(&mut plan, start, start + 2, Some(5), max);
                    expected.extend((start..start + 2).filter(|&p| p != 3 && p != 5));
                }
            }
            let pages: Vec<_> = plan
                .iter()
                .flat_map(|s| s.first..s.first + s.count)
                .collect();
            assert_eq!(pages, expected.into_iter().collect::<Vec<_>>());
            assert!(plan.iter().all(|s| s.count <= max));
            assert!(plan.windows(2).all(|s| s[0].end() == s[1].offset));
            assert!(a.reserve_group(&plan, 9 * PAGE).is_none());
            assert_eq!(a.free_pages(), 8);
            let run = a.reserve_group(&plan, PAGE).unwrap();
            for (i, &page) in pages.iter().enumerate() {
                assert!(a.hit(page, 1).is_none());
                unsafe {
                    std::ptr::write_bytes(virt::page_pointer(run.slot - i, PAGE), page as u8, PAGE);
                }
            }
            a.publish_group(run, &plan, Epoch::default());
            for page in pages {
                assert!(get(&mut a, page));
            }
            assert!(get(&mut a, 3));
            assert!(!get(&mut a, 5));
            let mut repeated = Vec::new();
            for s in plan {
                a.gaps(&mut repeated, s.first, s.first + s.count, None, max);
            }
            assert!(repeated.is_empty());
        }
    }
}

#[test]
fn pressure_prices_one_lease_across_nonadjacent_selected_extents() {
    virt::init(12);
    let mut a = Arena::new(32, 12);
    for i in 0..12 {
        install(&mut a, i);
    }
    let mut costs = arena::Costs::default();
    costs.observe(1, 120, 0);
    costs.observe(4, 120, 0);
    let mut work = Vec::new();
    for i in [16, 19, 22] {
        a.gaps(&mut work, i, i + 1, None, 4);
    }
    // A pinned earlier demand excludes the tail from this bid.
    assert!(a.schedule(&work, PAGE, 11, &costs).is_none());
    // Repetition cannot manufacture additional demand. An admitted
    // workspace that already covers the spans changes the opportunity cost.
    assert!(a.schedule(&work, PAGE, 1, &costs).is_none());
    assert!(a.schedule(&work, PAGE, 1, &costs).is_none());
    let lease = a.transient(12, 20, &costs).unwrap();
    assert!(lease.count >= work.len());
    let (run, n, durable) = a.schedule(&work, PAGE, 1, &costs).unwrap();
    assert!(!durable && n >= 2 && run.slot < 11);
    assert!(get(&mut a, 0));
    for (i, part) in work[..n].iter().enumerate() {
        let lease = arena::Span::leased(&work[..n], &run, part.first, 2).unwrap();
        assert_eq!((lease.slot, lease.count), (run.slot - i, 1));
        assert!(a.hit(part.first, 1).is_none());
        assert!(arena::Span::leased(&work[..n], &run, part.first + 1, 1).is_none());
    }
    virt::CAP.set(run.slot);
    assert!(arena::Span::leased(&work[..n], &run, 16, 1).is_none());
    assert!(arena::Span::leased(&work[..n], &run, 19, 1).is_some());
    a.revoke_tail();
    virt::CAP.set(12);
    for i in run.slot + 1 - run.count..12 {
        assert!(a.hit(i, 1).is_none());
    }
    assert!(get(&mut a, 0));
}

#[test]
fn raw_words_match_scalar_across_frontiers() {
    let bits = usize::BITS as usize;
    let n = 3 * bits + 1;
    let mut a = Arena::new(n, n);
    let mut b = Arena::new(n, n);
    for request in [1, 1, 2] {
        for (start, end) in [(bits - 1, 2 * bits + 1), (0, bits), (0, n), (n - 1, n)] {
            let fresh = (start..end).filter(|&i| b.visit(i, request)).count();
            assert_eq!(a.visit_raw(start, end, request), fresh);
            assert_eq!(a.dirty_words(), b.dirty_words());
        }
        a.settle();
        b.settle();
    }
}

#[test]
fn verification_waits_for_complete_unique_grants() {
    for capacity in 0..=16 {
        virt::init(capacity);
        let mut a = Arena::new(100, capacity);
        let mut published = 0;
        for (first, size) in [(40, 7), (1, 6), (17, 3)] {
            let width = size.min(capacity - published);
            let grant = a.assign(first, size);
            assert_eq!(a.shared_len(), published);
            assert!(a.hit(first, size).is_none());
            if width == 0 {
                assert!(grant.is_none());
                continue;
            }
            let run = grant.unwrap();
            assert_eq!(run.count, width);
            assert_eq!(run.slot + 1, published + width);
            assert_eq!(a.shared_len(), published);
            for j in 0..width {
                unsafe {
                    virt::page_pointer(run.slot - j, PAGE).write_bytes((first + j) as u8, PAGE)
                }
                assert!(!get(&mut a, first + j));
            }
            a.publish(first, run, Epoch::default());
            published += width;
            assert_eq!(a.hit(first, size).unwrap().count, width);
            assert_eq!(a.shared_len(), published);
            for j in 0..size {
                assert_eq!(get(&mut a, first + j), j < width);
            }
        }
        assert_eq!(a.capacity(), published);
    }
}

#[test]
#[should_panic(expected = "overlapping grants")]
fn repeated_address_is_never_assigned_two_owners() {
    virt::init(8);
    let mut a = Arena::new(32, 8);
    a.assign(4, 4);
    a.assign(3, 2);
}

#[test]
fn fractional_tick_rates_choose_the_true_minimum() {
    // Two singles cost five ticks. The four-page observation costs
    // eight. The exact rate per eliminated call is 2/3 of a tick.
    let mut c = arena::Costs::default();
    c.observe(1, 1, 1);
    c.observe(1, 1, 2);
    c.observe(4, 4, 4);
    assert_eq!(c.evidence(), (2, 5, 1, 4, 8));
    assert!(c.width(64, 0, 64) > 1);
    // A common denominator of six represents a 2.5 tick restoration
    // by 15 and a two-thirds tick saving by 4.
    for n in 1..=96usize {
        for physical in 1..=n {
            for held in 0..=physical {
                let start = held.max(1);
                let expected = (start..=physical)
                    .min_by_key(|&width| {
                        let displacement = if width == start { 0 } else { width - held };
                        displacement * 15 + n.div_ceil(width) * 4
                    })
                    .unwrap();
                assert_eq!(c.width(n, held, physical), expected);
            }
        }
    }
}
