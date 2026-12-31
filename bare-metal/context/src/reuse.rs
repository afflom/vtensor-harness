//! Exact products for one admitted volume. The verified layout makes each
//! operand start unique, including its expert, shape, encoding and scales.
//! A Store never rebinds its volume. The numerical program is immutable.
use alloc::{
    boxed::Box,
    collections::{BTreeMap, BinaryHeap},
    rc::Rc,
    vec::Vec,
};
use core::mem::size_of;

use super::{demand::Exact, packed};
use core::cmp::{Ordering, Reverse};

// The key is the operand actually consumed by the kernel. Float identity
// includes signed zero. Integer codes with a different scale do not alias.
// A single allocation survives across all compatible projections and routes.
#[derive(Clone)]
pub enum Key {
    Dense(Rc<Vec<f32>>),
    Eight(Rc<Vec<packed::Packet>>),
    Grouped(Rc<Vec<packed::Group>>),
}
impl Key {
    fn bytes(&self) -> usize {
        match self {
            Self::Dense(v) => v.capacity() * size_of::<f32>(),
            Self::Eight(v) => v.capacity() * size_of::<packed::Packet>(),
            Self::Grouped(v) => v.capacity() * size_of::<packed::Group>(),
        }
    }
}
impl Ord for Key {
    fn cmp(&self, other: &Self) -> Ordering {
        use Key::*;
        match (self, other) {
            (Dense(a), Dense(b)) => Exact(a).cmp(&Exact(b)),
            (Eight(a), Eight(b)) => a
                .iter()
                .map(|(d, x)| (d.to_bits(), x))
                .cmp(b.iter().map(|(d, x)| (d.to_bits(), x))),
            (Grouped(a), Grouped(b)) => a
                .iter()
                .map(|(d, x, s)| (d.to_bits(), x, s))
                .cmp(b.iter().map(|(d, x, s)| (d.to_bits(), x, s))),
            (Dense(_), _) | (Eight(_), Grouped(_)) => Ordering::Less,
            _ => Ordering::Greater,
        }
    }
}
impl PartialOrd for Key {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
impl PartialEq for Key {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other).is_eq()
    }
}
impl Eq for Key {}
// Composite products occupy a separate namespace. Their identity binds
// the entire linked layer, including its routing and ordered reduction.
#[derive(Clone, Copy, PartialOrd, Ord, PartialEq, Eq)]
pub enum Operator {
    Matrix(usize),
    Mixture(usize),
    Observation(usize),
}
// Payload classes belong to the exact encoded input. A single representative
// serves all operators, even when a later packet has a different allocation.
struct Input {
    bytes: usize,
    results: BTreeMap<Operator, Product>,
}
// The vocabulary consumer requests only this reduction. No text or
// conversation state is stored. The matrix product has its own namespace.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Scores {
    pub count: usize,
    pub winner: usize,
    pub digest: [u8; 32],
}
pub enum Payload {
    Vector(Vec<f32>),
    Scores(Box<Scores>),
}
pub trait Value: Sized {
    fn rows(&self) -> usize;
    fn bytes(&self) -> usize;
    fn store(&self, base: Operator) -> Payload;
    fn load(p: &Payload) -> Self;
}
impl Value for Vec<f32> {
    fn rows(&self) -> usize {
        self.len()
    }
    fn bytes(&self) -> usize {
        size_of_val(self.as_slice())
    }
    fn store(&self, base: Operator) -> Payload {
        assert!(!matches!(base, Operator::Observation(_)));
        Payload::Vector(self.clone())
    }
    fn load(p: &Payload) -> Self {
        let Payload::Vector(v) = p else {
            unreachable!()
        };
        v.clone()
    }
}
impl Value for Scores {
    fn rows(&self) -> usize {
        self.count
    }
    fn bytes(&self) -> usize {
        size_of::<Self>()
    }
    fn store(&self, base: Operator) -> Payload {
        assert!(matches!(base, Operator::Observation(_)) && self.winner < self.count);
        Payload::Scores(Box::new(*self))
    }
    fn load(p: &Payload) -> Self {
        let Payload::Scores(v) = p else {
            unreachable!()
        };
        **v
    }
}
struct Product {
    output: Payload,
    cost: u64,
    bytes: usize,
    last: usize,
    uses: usize,
}
#[derive(Default)]
pub struct Products {
    inputs: BTreeMap<Key, Input>,
    operators: BTreeMap<Operator, usize>,
    shared_bytes: usize,
    pub charged: usize,
    epoch: usize,
}
include!("../.local/system/residency.rs");
