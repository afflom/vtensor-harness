extern crate alloc;
#[path = "../src/demand.rs"]
mod demand;
use demand::*;

// Collect in the test observer only, through the production delivery path.
impl Routes {
    fn apply<T>(self, compute: impl FnMut(Selection, &[Use]) -> Vec<T>) -> Vec<Vec<T>> {
        self.prepare(|s| s).apply(compute)
    }
}
impl<P> Scheduled<P> {
    fn apply<T>(self, mut compute: impl FnMut(P, &[Use]) -> Vec<T>) -> Vec<Vec<T>> {
        let shape = self.shape().to_vec();
        let mut traffic = Traffic::default();
        let result: Vec<_> = self
            .fold(
                |plan, uses| compute(plan, uses).into_iter().map(|v| vec![v]).collect(),
                |state, i, rank, mut item| {
                    let row = state.get_or_insert_with(|| Vec::with_capacity(shape[i]));
                    assert_eq!(rank, row.len());
                    row.append(&mut item);
                },
                &mut traffic,
            )
            .into_iter()
            .map(Option::unwrap_or_default)
            .collect();
        assert!(shape.iter().copied().eq(result.iter().map(Vec::len)));
        result
    }
}
#[test]
fn partition_is_exact() {
    for n in 0..=7 {
        for mut k in 0usize..4usize.pow(n) {
            let labels: Vec<_> = (0..n)
                .map(|_| {
                    let a = k % 4;
                    k /= 4;
                    a
                })
                .collect();
            let p = Partition::new(labels.iter().copied());
            let reps: Vec<_> = p.owners.iter().map(|&i| labels[i]).collect();
            for (j, id) in reps.iter().enumerate() {
                assert_eq!(
                    p.multiplicity(j),
                    labels.iter().filter(|x| *x == id).count()
                );
            }
            let mut unique = reps.clone();
            unique.sort_unstable();
            unique.dedup();
            assert_eq!(unique.len(), reps.len());
            assert_eq!(p.expand(reps), labels);
            let (part, by_address) = Partition::indexed(labels.iter().copied());
            let mut gathered = vec![usize::MAX; by_address.len()];
            for (row, destination) in by_address {
                gathered[destination] = row;
            }
            assert_eq!(part.expand(gathered), labels);
        }
    }
}
#[test]
fn equality_preserves_all_bits() {
    let x = [[0.0], [-0.0], [f32::from_bits(1)], [0.0]];
    let p = Partition::new(x.iter().map(|a| Exact(a)));
    assert_eq!(p.owners, [0, 1, 2]);
    assert_eq!(p.expand(vec![0, 1, 2]), [0, 1, 2, 0]);
}
#[test]
fn no_rank_reassociation() {
    let choices = [
        vec![2, 0, 1],
        vec![1, 0, 2],
        vec![1, 2, 0],
        vec![2, 1, 0],
        vec![0, 1, 2],
        vec![0, 2, 1],
    ];
    for x in &choices {
        for y in &choices {
            for z in &choices {
                let input = [x.clone(), y.clone(), z.clone()];
                let mut claims = Claims::default();
                let out = Routes::new(&input, 3).apply(|selected, uses| {
                    let (id, _) = selected.extent(0, 3, 3, 1);
                    claims.claim(id);
                    uses.iter()
                        .map(|u| {
                            let p = u.position;
                            (p, input[p].iter().position(|&k| k == id).unwrap(), id)
                        })
                        .collect()
                });
                assert_eq!(claims.len(), 3);
                for (i, row) in out.iter().enumerate() {
                    for (r, &v) in row.iter().enumerate() {
                        assert_eq!(v, (i, r, input[i][r]))
                    }
                }
            }
        }
    }
}
#[test]
#[should_panic(expected = "duplicate expert")]
fn bad_selection() {
    Routes::new(&[vec![2, 1, 2]], 3);
}
#[test]
#[should_panic(expected = "unknown expert")]
fn missing_expert() {
    Routes::new(&[vec![3]], 3);
}
#[test]
#[should_panic(expected = "incomplete contraction")]
fn no_empty_results() {
    Routes::new(&[vec![1]], 2).apply::<usize>(|_, _| vec![]);
}
#[test]
#[should_panic(expected = "duplicate coefficient stream")]
fn double_stream() {
    let mut a = Claims::default();
    a.claim(0);
    a.claim(0);
}

#[test]
fn share_partitions_without_aliasing_results() {
    let part = Partition::new([7, 3, 7, 1, 3]);
    assert_eq!(part.owners, [0, 1, 3]);
    let mut gate = part.expand(vec![vec![2], vec![5], vec![9]]);
    gate[0][0] += 1;
    assert_eq!(gate, [[3], [5], [2], [9], [5]]);
    assert_eq!(part.expand(vec![11, 13, 17]), [11, 13, 11, 17, 13]);
}

#[test]
fn only_confirmed_adjacent_ranges_share_transport() {
    assert_eq!(boundaries([]), []);
    assert_eq!(boundaries([(0, 1, 9)]), [10]);
    for left in 1..=4 {
        for middle in 1..=4 {
            for right in 1..=4 {
                for gap in 0..=2 {
                    for disk in 0..=1 {
                        let a = 1 + left;
                        let b = a + gap + middle;
                        let c = b + right;
                        let ends =
                            boundaries([(0, 1, left), (0, a + gap, middle), (disk, b, right)]);
                        let mid_end = if disk == 0 { c } else { b };
                        assert_eq!(ends, [if gap == 0 { mid_end } else { a }, mid_end, c]);
                    }
                }
            }
        }
    }
    assert_eq!(boundaries([(0, 10, 5), (0, 0, 10)]), [15, 10]);
}
#[test]
#[should_panic(expected = "operand overflow")]
fn invalid_extent_cannot_wrap_to_another_operand() {
    boundaries([(0, usize::MAX, 1), (0, 0, 1)]);
}

#[path = "../src/ports.rs"]
#[allow(dead_code)]
mod ports;
use ports::{Port, Region};

#[test]
fn logical_access_precedes_physical_resolution() {
    // Both slots resolve successfully, even to the same physical value.
    // A resident alias must never grant a second logical right.
    const N: usize = Port::ffn_gate_inp as usize + 1;
    const STATE: Region<N> = Region::new(&[Port::attn_k]);
    let slots = [1; N];
    assert_eq!(STATE.resolve(&slots, Port::attn_k), 0);
    assert!(std::panic::catch_unwind(|| STATE.resolve(&slots, Port::ffn_gate_inp)).is_err());
    assert!(std::panic::catch_unwind(|| STATE.resolve(&[0; N], Port::attn_k)).is_err());
}

#[test]
fn each_route_lends_only_its_segment_to_each_consumer() {
    let choices = [vec![3, 0], vec![3, 2]];
    let mut groups = 0;
    let products = Routes::new(&choices, 4).apply(|selection, uses| {
        groups += 1;
        // Three interleaved projections, with distinct widths. A single
        // transport can cover all three but never extends a kernel slice.
        let spans = [(0, 8), (2, 12), (5, 16)].map(|(off, len)| selection.extent(off, len, 4, 9));
        uses.iter().map(|_| spans).collect()
    });
    assert_eq!(groups, 3);
    for (ids, row) in choices.iter().zip(products) {
        for (&id, spans) in ids.iter().zip(row) {
            let base = id * 9;
            assert_eq!(spans, [(base, 2), (base + 2, 3), (base + 5, 4)]);
        }
    }
}

#[test]
fn routing_domain_cannot_be_forged_by_dense_or_mismatched_weights() {
    assert_eq!(Selection::DENSE.extent(5, 7, 1, 0), (5, 7));
    for (count, pitch) in [(1, 7), (2, 0), (2, 7)] {
        assert!(std::panic::catch_unwind(|| Selection::DENSE.extent(0, 14, count, pitch)).is_err());
    }
    for (offset, len, count, pitch) in [
        (0, 10, 2, 0),
        (0, 10, 1, 10),
        (0, 9, 2, 5),
        (0, 10, 2, 4),
        (usize::MAX, 10, 2, 5),
    ] {
        assert!(std::panic::catch_unwind(|| {
            Routes::new(&[vec![1]], 2)
                .apply(|selection, _| vec![selection.extent(offset, len, count, pitch)])
        })
        .is_err());
    }
}

#[test]
fn plans_have_one_owner_and_keep_original_routing_order() {
    let choices = [vec![7, 1, 4], vec![4, 7, 6], vec![1, 6]];
    let schedule = Routes::new(&choices, 8).prepare(|s| s.extent(0, 8, 8, 1).0);
    assert_eq!(schedule.plans().copied().collect::<Vec<_>>(), [1, 4, 6, 7]);
    assert_eq!(schedule.apply(|id, uses| vec![id; uses.len()]), choices);
}

#[test]
fn release_equals_latest_actual_dependency_for_every_ordered_subset() {
    use core::cell::Cell;
    // Include the empty subset, holes, and every permutation of each subset.
    fn visit(remaining: &mut Vec<usize>, ids: &mut Vec<usize>, n: usize) {
        let choices = [ids.clone(), ids.iter().rev().copied().collect(), vec![]];
        let mut traffic = Traffic::default();
        let at = Cell::new(None);
        let mut prefixes = [0; 3];
        let mut expected_peak = 0;
        let mut expected_held = 0;
        let values = Routes::new(&choices, n)
            .prepare(|s| s.extent(0, n, n, 1).0)
            .fold(
                |producer, uses| {
                    assert!(at.get().is_none_or(|p| p < producer));
                    at.set(Some(producer));
                    // Count arrived rows and replace each already folded
                    // nonempty prefix by its single live accumulator.
                    let live: usize = choices
                        .iter()
                        .map(|row| {
                            let arrived = row.iter().filter(|&&p| p <= producer).count();
                            let done = row.iter().take_while(|&&p| p < producer).count();
                            arrived - done + usize::from(done > 0)
                        })
                        .sum();
                    expected_peak = expected_peak.max(live);
                    vec![producer; uses.len()]
                },
                |value, i, j, producer| {
                    assert_eq!(j, prefixes[i]);
                    prefixes[i] += 1;
                    assert_eq!(choices[i][j], producer);
                    let expected = *choices[i][..=j].iter().max().unwrap();
                    assert_eq!(at.get(), Some(expected));
                    expected_held += usize::from(producer != expected);
                    *value = Some(producer);
                },
                &mut traffic,
            );
        for (row, last) in choices.iter().zip(values) {
            assert_eq!(row.last().copied(), last);
        }
        assert_eq!(traffic.held, expected_held);
        assert_eq!(traffic.peak, expected_peak);
        assert_eq!(
            traffic.carries,
            choices.iter().filter(|row| !row.is_empty()).count()
        );
        assert_eq!(traffic.terms, choices.iter().map(Vec::len).sum());
        for i in 0..remaining.len() {
            ids.push(remaining.remove(i));
            visit(remaining, ids, n);
            remaining.insert(i, ids.pop().unwrap());
        }
    }
    let n = 7;
    visit(&mut (0..n).collect(), &mut Vec::new(), n);
}

#[test]
fn mismatched_trailing_dimensions_are_rejected() {
    let run = |s| {
        finish(
            vec![Some(vec![0.0])],
            vec![vec![1.]],
            s,
            |_, _: f32| (),
            |_, _, _| (),
        )
    };
    for scalars in [vec![], vec![vec![]], vec![vec![0., 1.]]] {
        assert!(std::panic::catch_unwind(|| run(scalars)).is_err());
    }
}
