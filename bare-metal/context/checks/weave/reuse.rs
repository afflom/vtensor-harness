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
impl Products {
    pub fn contains(&self, base: Operator) -> bool {
        self.operators.contains_key(&base)
    }
    pub fn inventory(&self) -> (usize, usize) {
        (self.inputs.len(), self.shared_bytes)
    }
    pub fn ready(&self, base: Operator, key: &Key) -> bool {
        self.inputs
            .get(key)
            .is_some_and(|x| x.results.contains_key(&base))
    }
    pub fn get<T: Value>(&mut self, base: Operator, x: &Key) -> Option<T> {
        let input = self.inputs.get_mut(x)?;
        let p = input.results.get_mut(&base)?;
        p.uses = p.uses.saturating_add(1);
        p.last = self.epoch;
        Some(T::load(&p.output))
    }
    // Estimate the admitted extents of the payload and its descriptors.
    // Map nodes and allocator fragmentation remain outside this estimate.
    fn input_charge(x: &Key) -> usize {
        crate::platform::charge(x.bytes()).unwrap()
            + crate::platform::charge(size_of::<Vec<f32>>() + 2 * size_of::<usize>()).unwrap()
            + crate::platform::charge(size_of::<Input>() + size_of::<Key>()).unwrap()
    }
    fn result_charge(y: &impl Value) -> usize {
        crate::platform::charge(y.bytes()).unwrap()
            + crate::platform::charge(size_of::<Product>() + size_of::<Operator>()).unwrap()
    }
    // The same entry lookup quotes the marginal price and commits the result.
    // A refusal leaves no empty owner, extra input charge or result copy.
    pub fn retain(
        &mut self,
        base: Operator,
        x: &Key,
        y: &impl Value,
        cost: u64,
        budget: usize,
        worth: impl FnOnce(usize, u64) -> bool,
    ) -> bool {
        use alloc::collections::btree_map::Entry;
        let bytes = Self::result_charge(y);
        let room = budget.saturating_sub(self.charged);
        if bytes > room {
            return false;
        }
        let entry = self.inputs.entry(x.clone());
        let extra = match &entry {
            Entry::Vacant(_) => Self::input_charge(x),
            Entry::Occupied(e) => {
                assert!(!e.get().results.contains_key(&base), "duplicate result");
                0
            }
        };
        if extra > room - bytes || !worth(bytes + extra, cost) {
            return false;
        }
        let input = entry.or_insert_with(|| Input {
            bytes: extra,
            results: BTreeMap::new(),
        });
        input.results.insert(
            base,
            Product {
                output: y.store(base),
                cost,
                bytes,
                last: self.epoch,
                uses: 1,
            },
        );
        *self.operators.entry(base).or_default() += 1;
        self.shared_bytes += extra;
        self.charged += bytes + extra;
        true
    }
    // A past request size cannot bound future reuse. Reclaim on actual pressure.
    // Multiple, nonconsecutive activations of the same operand may coexist.
    // Released vectors go back to the allocator for later activations.
    pub fn settle(&mut self, capacity: usize) {
        self.epoch = self.epoch.checked_add(1).unwrap();
        if self.charged <= capacity {
            return;
        }
        let epoch = self.epoch;
        if capacity == 0 {
            self.inputs.clear();
            self.operators.clear();
            self.charged = 0;
            self.shared_bytes = 0;
            return;
        }
        // Attribute the input rent across its owners. Actual reclamation
        // releases that input only after its final result leaves.
        let mut ranks = Vec::new();
        for (key, input) in &self.inputs {
            let share = input.bytes.div_ceil(input.results.len());
            for (&base, p) in &input.results {
                let benefit = u128::from(p.cost) * p.uses as u128;
                let rent = (p.bytes + share) as u128 * (epoch - p.last) as u128;
                let score = benefit.saturating_mul(usize::MAX as u128) / rent;
                ranks.push(Reverse((score, p.last, ranks.len(), base, key.clone())));
            }
        }
        // Heapify once. Pop only the victims needed to repay the deficit.
        // Insertion order breaks ties without comparing whole input vectors.
        let mut ranks = BinaryHeap::from(ranks);
        while self.charged > capacity {
            let Reverse((_, _, _, base, key)) = ranks.pop().unwrap();
            let input = self.inputs.get_mut(&key).unwrap();
            self.charged -= input.results.remove(&base).unwrap().bytes;
            if input.results.is_empty() {
                self.charged -= input.bytes;
                self.shared_bytes -= input.bytes;
                self.inputs.remove(&key);
            }
            let count = self.operators.get_mut(&base).unwrap();
            *count -= 1;
            if *count == 0 {
                self.operators.remove(&base);
            }
        }
    }
}
