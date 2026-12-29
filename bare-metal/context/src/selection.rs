// The score comparator is total on finite values, with position breaking
// ties. Select only the demanded set before imposing its consumer's order.
use alloc::vec::Vec;
pub fn selected(scores: &[f32], count: usize) -> Vec<usize> {
    assert!(count <= scores.len());
    let mut order: Vec<_> = (0..scores.len()).collect();
    if count != 0 && count < scores.len() {
        order.select_nth_unstable_by(count, |&a, &b| {
            scores[b].partial_cmp(&scores[a]).unwrap().then(a.cmp(&b))
        });
    }
    order.truncate(count);
    order
}
pub fn ranked(scores: &[f32], count: usize) -> Vec<usize> {
    let mut ids = selected(scores, count);
    ids.sort_unstable_by(|&a, &b| scores[b].partial_cmp(&scores[a]).unwrap().then(a.cmp(&b)));
    ids
}
