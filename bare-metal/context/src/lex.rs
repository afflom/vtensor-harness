//! Ordered scalar partition, exact-piece lookup and ranked adjacent merges.
use super::*;
fn at(t: &[u8], i: usize) -> usize {
    u32::from_le_bytes(t.as_chunks::<{ size_of::<u32>() }>().0[i]) as usize
}
include!("../.local/system/partition.rs");
fn lookup(n: usize, compare: impl Fn(usize) -> core::cmp::Ordering) -> Option<usize> {
    let (mut l, mut r) = (0, n);
    while l < r {
        let m = (l + r) / 2;
        match compare(m) {
            core::cmp::Ordering::Less => l = m + 1,
            core::cmp::Ordering::Greater => r = m,
            _ => return Some(m),
        }
    }
    None
}
// The closure for one live left coordinate and one reduction-tree vertex.
use core::cmp::Reverse;
pub(crate) struct Cell {
    id: usize,
    left: usize,
    right: usize,
    offer: Option<usize>,
    winner: usize,
}
