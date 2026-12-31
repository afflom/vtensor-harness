// Each generated traversal uses the same physical stream on an independent
// noncommutative coefficient algebra. Exhaust all nonempty row partitions.
mod packed {
    pub(super) use super::{Coefficients, RowPlan};
}
type Key = Vec<u16>;
type V = Vec<f32>;
fn ticks() -> u64 {
    0
}
#[allow(dead_code)]
#[path = "../src/team.rs"]
mod team;
include!("../src/projection.rs");
#[derive(Clone, Copy)]
struct Weight {
    disk: usize,
    off: usize,
    stride: usize,
    rows: usize,
    n: usize,
    fmt: usize,
}
#[derive(Default)]
struct Receipt {
    formats: std::collections::BTreeMap<usize, (usize, usize, u64)>,
    prepared: usize,
    blocks: usize,
    stream: u64,
    shared_groups: usize,
    direct_groups: usize,
}
struct Store {
    receipt: Receipt,
    bytes: Vec<u8>,
    boundaries: usize,
    visits: usize,
}
impl Store {
    fn rows(
        &mut self,
        disk: usize,
        off: usize,
        stride: usize,
        rows: usize,
        through: usize,
        mut consume: impl FnMut(&[u8]),
    ) {
        assert_eq!(
            (disk, off, rows * stride, through),
            (0, 0, self.bytes.len(), self.bytes.len())
        );
        self.visits += 1;
        let mut start = 0;
        for n in 1..=rows {
            if n == rows || self.boundaries & (1 << (n - 1)) != 0 {
                consume(&self.bytes[start..n * stride]);
                start = n * stride;
            }
        }
    }
}
#[test]
fn joined_rows() {
    let input = vec![u16::MAX, 2, 3];
    let words = [
        [0u16, 1, 2],
        [7, 8, 9],
        [u16::MAX, 2, 5],
        [3, 1, 1],
        [0, 1, 2],
        [42, 8, 5],
    ];
    let bytes = words
        .iter()
        .flatten()
        .flat_map(|v| v.to_le_bytes())
        .collect::<Vec<_>>();
    let expected = words
        .iter()
        .map(|row| {
            let dot = row
                .iter()
                .zip(&input)
                .enumerate()
                .fold(0u16, |r, (k, (v, a))| {
                    r ^ v.wrapping_mul(*a).rotate_left((row.len() - 1 - k) as u32)
                });
            f32::from(!dot)
        })
        .collect::<V>();
    let rows = words.len();
    let weight = Weight {
        disk: 0,
        off: 0,
        stride: bytes.len() / rows,
        rows,
        n: input.len(),
        fmt: 0,
    };
    for boundaries in 0..1 << (rows - 1) {
        for span in 1..=rows {
            let mut db = Store {
                receipt: Receipt::default(),
                bytes: bytes.clone(),
                boundaries,
                visits: 0,
            };
            let mut got = Vec::new();
            READS.set(0);
            let mut join = |at: usize, part: &[f32]| {
                assert_eq!(at, got.len());
                assert_eq!(READS.get(), (at + part.len()) * input.len());
                assert!(!part.is_empty() && part.len() <= span);
                got.extend_from_slice(part);
            };
            let reduction = projection::Delivery::Reduce(span, &mut join);
            let window = projection::Projection {
                db: &mut db,
                weight,
                through: bytes.len(),
                consumers: 1,
            }
            .consume::<Observation>(&[&input], reduction);
            assert_eq!(window[0].len(), span);
            assert_eq!(got, expected);
            assert_eq!(
                (db.visits, db.receipt.prepared, db.receipt.blocks),
                (1, rows, rows)
            );
            let full = projection::Projection {
                db: &mut db,
                weight,
                through: bytes.len(),
                consumers: 2,
            }
            .contract::<Observation>(&[&input, &input], Vec::as_slice);
            assert_eq!(full, [expected.clone(), expected.clone()]);
            assert_eq!(db.visits, 2);
        }
    }
}
