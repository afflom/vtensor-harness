//! Ordered scalar partition, exact-piece lookup and ranked adjacent merges.
use super::*;
fn at(t: &[u8], i: usize) -> usize {
    u32::from_le_bytes(t.as_chunks::<{ size_of::<u32>() }>().0[i]) as usize
}
fn category(c: char) -> u8 {
    RANGES[RANGES.partition_point(|v| v.0 <= c as u32) - 1].1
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
// Generic adjacent-rewrite storage. Stable ordinal breaks equal prices.
// One scratch allocation per growing domain, reused across segments.
use alloc::collections::BinaryHeap;
use core::cmp::Reverse;
struct Cell {
    id: usize,
    left: usize,
    right: usize,
}
#[derive(Default)]
struct Rewrites {
    cells: Vec<Cell>,
    pending: BinaryHeap<Reverse<(usize, usize, usize, usize, usize, usize)>>,
}
impl Rewrites {
    fn resolve(
        &mut self,
        source: impl Iterator<Item = usize>,
        output: &mut Vec<usize>,
        edge: impl Fn(usize, usize) -> Option<(usize, usize)>,
    ) {
        self.cells.clear();
        self.cells.extend(source.enumerate().map(|(i, id)| Cell {
            id,
            left: i.saturating_sub(1),
            right: i + 1,
        }));
        let cells = &mut self.cells;
        let pending = &mut self.pending;
        let offer = |cells: &[Cell], i: usize, pending: &mut BinaryHeap<_>| {
            let a = &cells[i];
            if let Some(b) = cells.get(a.right) {
                if let Some((priority, value)) = edge(a.id, b.id) {
                    pending.push(Reverse((priority, i, a.right, a.id, b.id, value)));
                }
            }
        };
        for i in 0..cells.len() {
            offer(cells, i, pending)
        }
        while let Some(Reverse((_, i, j, a, b, id))) = pending.pop() {
            if cells[i].id != a || cells[i].right != j || cells[j].id != b {
                continue;
            }
            let next = cells[j].right;
            cells[i].id = id;
            cells[i].right = next;
            cells[j].right = cells.len();
            if next < cells.len() {
                cells[next].left = i
            }
            if i != 0 {
                offer(cells, cells[i].left, pending)
            }
            offer(cells, i, pending);
        }
        let mut i = 0;
        while let Some(node) = cells.get(i) {
            output.push(node.id);
            i = node.right;
        }
    }
}
pub fn encode(text: &str) -> Vec<usize> {
    let mut ids = Vec::new();
    extend(text, &mut ids);
    ids
}
