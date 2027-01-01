include!("../.local/system/holds.rs");
use holds::{cover, Scope};
use std::panic::catch_unwind;

#[test]
fn scatter_matches_expanded_coordinates() {
    // Deliberately expand both axes in the oracle. The producer must not.
    let axis = 0..=4usize;
    let mut triples = Vec::new();
    for first in axis.clone() {
        for count in axis.clone() {
            for offset in axis.clone() {
                triples.push((first, count, offset));
            }
        }
    }
    for capacity in axis.clone() {
        for pages in axis.clone() {
            for &a in &triples {
                for &b in &triples {
                    let spans = [a, b];
                    let expanded: Vec<_> = spans
                        .iter()
                        .flat_map(|&(lo, n, start)| (0..n).map(move |i| (lo + i, start + i)))
                        .collect();
                    let expected = spans.iter().all(|&(_, n, _)| n > 0)
                        && expanded.iter().all(|&(i, _)| i < capacity)
                        && expanded.windows(2).all(|w| w[0].0 < w[1].0)
                        && expanded.iter().map(|&(_, j)| j).eq(0..pages);
                    assert_eq!(cover(capacity, pages, spans), expected);
                }
            }
        }
    }
    assert!(!cover(0, 0, []));
    let top = usize::MAX;
    assert!(cover(top, top, [(0, top, 0)]));
    assert!(!cover(top, top, [(0, top, 0), (top, 1, top)]));
    assert!(!cover(top, 1, [(top, 1, 0)]));
    assert!(!cover(top, 1, [(0, 1, top)]));
    assert!(!cover(top, top, [(1, top, 0)]));
}

#[test]
fn only_verified_views_reach_the_consumer() {
    assert!(holds::PROGRAM_ID.starts_with("blake3:"));
    for permit in [false, true] {
        for binding in [false, true] {
            for verified in [false, true] {
                let scope = catch_unwind(|| Scope::open(permit, binding, verified));
                assert_eq!(scope.is_ok(), permit && binding);
                if let Ok(mut scope) = scope {
                    let mut issues = 0;
                    scope.prepare(|| issues += 1);
                    scope.prepare(|| panic!("redundant transfer"));
                    assert_eq!(issues, usize::from(!verified));
                    let mut seen = None;
                    let bytes = [5, 8];
                    scope.lend(&bytes, |view| seen = Some(view.as_ptr()));
                    assert_eq!(seen, Some(bytes.as_ptr()));
                }
            }
        }
    }
    let mut unverified = Scope::open(true, true, false);
    assert!(catch_unwind(std::panic::AssertUnwindSafe(
        || unverified.prepare(|| panic!("transfer failed"))
    ))
    .is_err());
    assert!(catch_unwind(|| unverified.lend(&[], |_| {})).is_err());
}

#[test]
fn cancellation_does_not_end_a_siblings_borrow() {
    use std::sync::{
        atomic::{AtomicBool, Ordering::SeqCst},
        Barrier,
    };
    let permitted = AtomicBool::new(true);
    let gate = Barrier::new(2);
    let mut bytes = [5u8, 8];
    let mut reads = Vec::new();
    Scope::open(permitted.load(SeqCst), true, true).lend(&bytes, |view| {
        std::thread::scope(|workers| {
            let sibling = workers.spawn(|| {
                gate.wait();
                assert!(!permitted.load(SeqCst));
                view[1]
            });
            reads.push(view[0]);
            permitted.store(false, SeqCst);
            gate.wait();
            reads.push(sibling.join().unwrap());
        });
    });
    bytes.fill(0);
    assert_eq!(reads, [5, 8]);
    assert!(catch_unwind(|| Scope::open(permitted.load(SeqCst), true, true)).is_err());
}
