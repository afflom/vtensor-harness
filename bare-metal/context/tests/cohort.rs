// Independent finite workload. The exact same ordered lookup, partition,
// support, table and delivery programs are linked into the guest.
#![allow(dead_code)]
extern crate alloc;
use std::{cell::OnceCell, rc::Rc};
#[path = "../src/demand.rs"]
mod demand;
#[path = "../.local/system/platform.rs"]
mod platform;
#[path = "../src/reuse.rs"]
mod reuse;
use reuse::{Key, Operator};
type V = Vec<f32>;
mod dispatch {
    pub const PACKET_CLASSES: usize = 2;
}
mod prism_products {
    pub const LANES: usize = 2;
}
mod packed {
    pub use super::prism_products::LANES;
    pub const SUMS: usize = LANES;
    pub const CORRECTION_PRODUCTS: usize = SUMS;
    pub const FACTOR_MASK: u8 = 3;
    pub type Packet = (f32, ());
    pub type Group = (f32, [i8; LANES], [i16; SUMS]);
    fn unpack(s: &[i16; SUMS]) -> [i16; SUMS] {
        *s
    }
    pub trait ResidueInput {
        type Header;
        fn header(minima: [u8; SUMS]) -> Self::Header;
        fn group(&self) -> &Group;
        fn minimum(&self, header: &Self::Header) -> i32;
    }
    mod partial {
        include!("../src/partial.rs");
    }
    pub use partial::{Bound, Terms};
}
struct Packet<'a> {
    x: &'a [f32],
    keys: [Key; 2],
    terms: OnceCell<Vec<packed::Terms>>,
}
impl<'a> Packet<'a> {
    fn new(x: &'a [f32]) -> Self {
        let a = [x[0] as i8, x[1] as i8];
        Self {
            x,
            keys: [
                Key::Dense(Rc::new(x.to_vec())),
                Key::Grouped(Rc::new(vec![(1., a, a.map(i16::from))])),
            ],
            terms: OnceCell::new(),
        }
    }
    fn key(&self, class: usize, _: &mut Receipt) -> &Key {
        &self.keys[class]
    }
}
impl Key {
    fn grouped_view(&self) -> &[packed::Group] {
        let Self::Grouped(g) = self else { panic!() };
        g
    }
}
#[derive(Default)]
struct Arena(usize);
impl Arena {
    fn settle(&mut self) {}
    fn discretionary(&self) -> usize {
        self.0
    }
}
#[derive(Default)]
struct Price;
impl Price {
    fn worth(&self, _: usize, _: u64) -> bool {
        true
    }
}
#[derive(Default)]
struct Receipt {
    projections: usize,
    streamed_bytes: usize,
    stream: u64,
    reused: usize,
    mixtures: usize,
    skipped_bytes: usize,
    retained: usize,
    demands: usize,
    consumers: usize,
    required_bytes: usize,
    partial_built: usize,
    partial_bound: usize,
    partial_rows: usize,
    partial_ticks: u64,
    partitions: usize,
}
#[derive(Default)]
struct Store {
    receipt: Receipt,
    products: reuse::Products,
    arena: Arena,
    price: Price,
}
struct Frontier<'a> {
    db: &'a mut Store,
    reserve: usize,
    history_charge: usize,
    composing: bool,
}
struct Operand {
    weight: Weight,
    through: usize,
}
#[derive(Copy, Clone)]
struct Weight {
    n: usize,
    rows: usize,
    len: usize,
    off: usize,
    group: bool,
}
mod projection {
    use super::*;
    pub struct Projection<'a> {
        pub db: &'a mut Store,
        pub weight: Weight,
        pub through: usize,
        pub consumers: usize,
    }
}
fn ticks() -> u64 {
    0
}
fn operand(off: usize, group: bool, rows: usize) -> Operand {
    Operand {
        weight: Weight {
            n: 2,
            rows,
            len: rows * 2,
            off,
            group,
        },
        through: 0,
    }
}
impl Weight {
    fn kernel(self) -> Self {
        self
    }
    fn class(self) -> usize {
        self.group.into()
    }
    fn correction(self) -> bool {
        self.group
    }
    fn columns(self, i: usize) -> [u8; 2] {
        [(self.off + i) as u8 & 3, i as u8 & 3]
    }
    fn execute(self, p: projection::Projection, src: &[&Key]) -> Vec<V> {
        assert_eq!(src.len(), p.consumers);
        src.iter()
            .map(|k| {
                (0..self.rows)
                    .map(|i| {
                        let [a, b] = self.columns(i).map(f32::from);
                        match k {
                            Key::Dense(x) => x[0] * a + x[1] * b,
                            Key::Grouped(g) => f32::from(g[0].1[0]) * a + f32::from(g[0].1[1]) * b,
                            _ => panic!(),
                        }
                    })
                    .collect()
            })
            .collect()
    }
    fn partial(self, p: projection::Projection, src: &[&[packed::Bound]]) -> Vec<V> {
        assert_eq!(src.len(), p.consumers);
        src.iter()
            .map(|v| {
                (0..self.rows)
                    .map(|i| v[0].1.evaluate(&self.columns(i)) as f32)
                    .collect()
            })
            .collect()
    }
}
include!("../.local/system/resolution.rs");
include!("../.local/system/cohort.rs");

#[test]
fn disclosed_misses() {
    // All hit subsets, both authorities, interleaved codecs and aliases
    // that are equivalent only after quantization. Force both realizations.
    for capacity in [0, usize::MAX] {
        for private in [false, true] {
            for hits in 0..8 {
                let mut store = Store::default();
                store.arena.0 = capacity;
                let mut f = Frontier {
                    db: &mut store,
                    reserve: 0,
                    history_charge: 0,
                    composing: private,
                };
                let packets = [
                    Packet::new(&[-2., 1.]),
                    Packet::new(&[3., 4.]),
                    Packet::new(&[1., 0.]),
                    Packet::new(&[-2.25, 1.]),
                ];
                let inputs = packets.each_ref();
                let rows = packed::Terms::COUNT / packed::Terms::PER_ROW + 1;
                for (i, p) in inputs[..3].iter().enumerate() {
                    if hits & (1 << i) != 0 {
                        f.apply([operand(0, true, rows)], &[p]);
                    }
                }
                let before = f.db.receipt.partial_built;
                let actual = f.apply(
                    [
                        operand(0, true, rows),
                        operand(2, false, rows),
                        operand(4, true, rows),
                    ],
                    &inputs,
                );
                for (j, off) in [0, 2, 4].into_iter().enumerate() {
                    let w = operand(off, j != 1, rows).weight;
                    let keys = packets
                        .iter()
                        .map(|p| &p.keys[w.class()])
                        .collect::<Vec<_>>();
                    assert_eq!(actual[j], f.evaluate(operand(off, j != 1, rows), &keys));
                }
                assert_ne!(actual[1][0], actual[1][3]);
                assert_eq!(actual[0][0], actual[0][3]);
                assert_eq!(
                    f.db.receipt.partial_built,
                    if capacity == 0 { 0 } else { 3 }
                );
                assert_eq!(f.db.receipt.reused, if private { 0 } else { before });
            }
        }
    }
}

#[test]
fn collective_only() {
    let mut store = Store::default();
    store.arena.0 = usize::MAX;
    let mut f = Frontier {
        db: &mut store,
        reserve: 0,
        history_charge: 0,
        composing: true,
    };
    let p = Packet::new(&[1., 2.]);
    let bound = packed::Terms::COUNT / packed::Terms::PER_ROW;
    f.apply(
        [
            operand(0, true, bound),
            operand(2, false, 1),
            operand(4, true, 1),
        ],
        &[&p],
    );
    assert_eq!(
        (f.db.receipt.partial_built, f.db.receipt.partial_bound),
        (1, 2)
    );
}
