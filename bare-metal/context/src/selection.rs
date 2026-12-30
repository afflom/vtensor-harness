//! One pass over independently demanded scores. Only the model's winners
//! remain live. A higher score wins, with earlier ordinals winning ties.
use alloc::{collections::BinaryHeap, vec::Vec};
use core::cmp::Ordering;

#[derive(Clone, Copy, PartialEq)]
struct Candidate {
    score: f32,
    ordinal: usize,
}
impl Eq for Candidate {}
impl Ord for Candidate {
    fn cmp(&self, other: &Self) -> Ordering {
        // The worst retained score is always the heap root. Use numeric
        // equality for signed zeros, exactly as in the ordered reduction.
        other
            .score
            .partial_cmp(&self.score)
            .unwrap()
            .then(self.ordinal.cmp(&other.ordinal))
    }
}
impl PartialOrd for Candidate {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
pub struct Winners {
    keep: usize,
    seen: usize,
    heap: BinaryHeap<Candidate>,
}
impl Winners {
    pub fn new(keep: usize) -> Self {
        Self {
            keep,
            seen: 0,
            heap: BinaryHeap::with_capacity(keep),
        }
    }
    pub fn offer(&mut self, score: f32) {
        assert!(score.is_finite());
        let item = Candidate {
            score,
            ordinal: self.seen,
        };
        self.seen += 1;
        if self.heap.len() < self.keep {
            self.heap.push(item);
        } else if self.heap.peek().is_some_and(|worst| item < *worst) {
            *self.heap.peek_mut().unwrap() = item;
        }
    }
    pub fn causal(self, expected: usize) -> Vec<usize> {
        assert_eq!(self.seen, expected);
        assert_eq!(self.heap.len(), self.keep);
        let mut ids: Vec<_> = self.heap.into_iter().map(|item| item.ordinal).collect();
        ids.sort_unstable();
        ids
    }
    #[cfg(test)]
    pub fn retained(&self) -> usize {
        self.heap.len()
    }
}
fn best(scores: &[f32], count: usize) -> Winners {
    assert!(count <= scores.len());
    let mut chosen = Winners::new(count);
    if count != 0 {
        for &score in scores {
            chosen.offer(score);
        }
    }
    chosen
}
pub fn ranked(scores: &[f32], count: usize) -> Vec<usize> {
    best(scores, count)
        .heap
        .into_sorted_vec()
        .into_iter()
        .map(|item| item.ordinal)
        .collect()
}
#[cfg(test)]
pub fn selected(scores: &[f32], count: usize) -> Vec<usize> {
    if count == 0 {
        return Vec::new();
    }
    best(scores, count).causal(scores.len())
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
