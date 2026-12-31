extern crate alloc;
#[path = "../src/selection.rs"]
mod selection;
#[test]
fn partial_ranking_preserves_ties_and_causal_order() {
    for n in 0..=6 {
        let candidates = [0.0f32, -0.0, 3., -4.];
        for mut m in 0..candidates.len().pow(n) {
            let s: Vec<_> = (0..n)
                .map(|_| {
                    let v = candidates[m % candidates.len()];
                    m /= candidates.len();
                    v
                })
                .collect();
            let mut ranks: Vec<_> = (0..s.len()).collect();
            ranks.sort_unstable_by(|&a, &b| s[b].partial_cmp(&s[a]).unwrap().then(a.cmp(&b)));
            for k in 0..=s.len() {
                assert_eq!(selection::ranked(&s, k), ranks[..k]);
                let mut chosen = selection::selected(&s, k);
                chosen.sort_unstable();
                let mut expected = ranks[..k].to_vec();
                expected.sort_unstable();
                assert_eq!(chosen, expected);
            }
        }
    }
}

#[test]
fn repeated_partition_with_many_ties_matches_full_sort() {
    for n in [127, 256, 4097, 65537] {
        let scores: Vec<_> = (0..n).map(|x| ((x as usize * 97) % 29) as f32).collect();
        let mut order: Vec<_> = (0..scores.len()).collect();
        order.sort_unstable_by(|&a, &b| scores[b].partial_cmp(&scores[a]).unwrap().then(a.cmp(&b)));
        for k in [0, 1, n / 16, n / 2, n - 1, n] {
            assert_eq!(selection::ranked(&scores, k), order[..k]);
        }
    }
}

#[test]
fn query_range_is_exact_intersection_with_observed_suffix() {
    for group in 0..=8 {
        for top in 0..=16 {
            for first in 0..=24 {
                for n in 0..=12 {
                    for skip in 0..=n {
                        let expected: Vec<_> = (skip..n)
                            .filter(|i| group != 0 && (first + i + 1) / group > top / group)
                            .collect();
                        let start = selection::query_start(first, n, skip, group, top);
                        assert_eq!((start..n).collect::<Vec<_>>(), expected);
                    }
                }
            }
        }
    }
}

#[test]
fn streaming_retains_only_winners_for_all_input_orders() {
    for width in [0, 1, 3, 31, 511] {
        for direction in [-1., 0., 1.] {
            let mut reference = Vec::new();
            for i in 0..65537 {
                let v = i as f32 * direction;
                reference.push((i, v));
            }
            let ids = selection::causal(reference.iter().map(|v| v.1), reference.len(), width);
            reference.sort_unstable_by(|(i, a), (j, b)| b.partial_cmp(a).unwrap().then(i.cmp(j)));
            let mut expected = reference[..width].iter().map(|v| v.0).collect::<Vec<_>>();
            expected.sort_unstable();
            assert_eq!(ids, expected);
        }
    }
}

#[test]
#[should_panic]
fn invalid_score_never_enters_the_frontier() {
    selection::causal(core::iter::once(f32::NAN), 1, 1);
}

#[test]
#[should_panic]
fn short_stream_cannot_settle() {
    selection::causal([1., 2.].into_iter(), 3, 1);
}

#[test]
fn query_domain_reaches_last_representable_frontier() {
    let end = usize::MAX;
    for group in [1, 2, 7, end - 1, end] {
        for top in [0, end - 2, end - 1, end] {
            assert_eq!(selection::retained(group, top), top / group);
            let expected = (0..3).find(|i| (end - 3 + i + 1) / group > top / group);
            assert_eq!(selection::query_start(end - 3, 3, 0, group, top), expected.unwrap_or(3));
        }
    }
}
