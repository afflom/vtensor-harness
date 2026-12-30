//! The released rank program supplies the order, heap and reduction.
//! This adapter owns the live, streamed rows until the producer completes.
use alloc::vec::Vec;
include!("../.local/system/rank.rs");

pub fn causal(scores: impl Iterator<Item = f32>, expected: usize, count: usize) -> Vec<usize> {
    assert!(count <= expected);
    if count == 0 {
        return Vec::new();
    }
    let mut seen = 0;
    let rows = scores.map(|v| {
        let id = u32::try_from(seen).expect("ordinal outside admitted rank domain");
        seen += 1;
        (id, v)
    });
    let mut ids = alloc::vec![0;count];
    let mut values = alloc::vec![0.;count];
    streamed(rows, &mut ids, &mut values, Order::Causal).expect("invalid ranking stream");
    assert_eq!(seen, expected);
    ids.into_iter().map(|i| i as usize).collect()
}
pub fn ranked(scores: &[f32], count: usize) -> Vec<usize> {
    if count == 0 {
        return Vec::new();
    }
    assert!(count <= scores.len());
    let mut ids = alloc::vec![0;count];
    indexed(scores, &mut ids).expect("invalid selection domain");
    ids.into_iter().map(|i| i as usize).collect()
}
pub fn winner(scores: &[f32]) -> usize {
    let mut id = [0];
    indexed(scores, &mut id).expect("invalid vocabulary domain");
    id[0] as usize
}
#[cfg(test)]
pub fn selected(scores: &[f32], count: usize) -> Vec<usize> {
    causal(scores.iter().copied(), scores.len(), count)
}

// The first sparse query is at completion of group floor(top/group)+1.
// Intersect that boundary with the observable suffix in constant time.
pub fn query_start(first: usize, len: usize, skip: usize, group: usize, top: usize) -> usize {
    assert!(skip <= len);
    if group == 0 {
        return len;
    }
    let onset = (top / group * group).saturating_add(group - 1);
    onset.saturating_sub(first).clamp(skip, len)
}
