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
