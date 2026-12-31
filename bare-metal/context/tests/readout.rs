//! Verify the observation boundary with an independent finite domain.
//! Identity coefficients expose the exact input bits as scores.
extern crate alloc;
#[path = "../../inputs/products/lifecycle.rs"]
mod lifecycle;
#[allow(dead_code)]
mod protocol {
    include!("../.local/system/protocol.rs");
}
#[allow(dead_code)]
#[path = "../src/selection.rs"]
mod selection;
mod lex {
    const TABLE: &[&[u8]] = &[b"a", b"bc", b"", b"end"];
    pub fn count() -> usize {
        TABLE.len()
    }
    pub fn piece(i: usize) -> &'static [u8] {
        TABLE[i]
    }
    pub fn end(i: usize) -> bool {
        i + 1 == count()
    }
}
#[allow(dead_code)]
#[path = "../src/demand.rs"]
mod demand;
#[allow(dead_code)]
#[path = "../.local/system/platform.rs"]
mod platform;
#[allow(dead_code)]
#[path = "../src/reuse.rs"]
mod reuse;
// The independent fixture only admits dense values.
mod packed {
    pub struct Identity;
    pub type Packet = (f32, ());
    pub type Group = (f32, (), ());
}
use reuse::{Key, Operator};
type V = Vec<f32>;
struct Sequence;
struct Packet(Key);
impl Packet {
    fn new(x: &V) -> Self {
        Self(Key::Dense(std::rc::Rc::new(x.clone())))
    }
    fn key(&self, (): (), _: &mut Receipt) -> &Key {
        &self.0
    }
}
const PREDICT: usize = 1;
const INPUT_VOCABULARY: usize = 2;
#[derive(Copy, Clone, Debug, PartialEq)]
struct Weight {
    off: usize,
    rows: usize,
    len: usize,
}
fn binding(grant: usize, stage: Option<usize>, port: usize) -> Weight {
    assert_eq!((grant, stage, port), (PREDICT, None, INPUT_VOCABULARY));
    let rows = lex::count();
    Weight {
        off: port,
        rows,
        len: rows * rows * size_of::<f32>(),
    }
}
impl Weight {
    fn kernel(self) -> Program {
        Program::Identity
    }
}
impl Key {
    fn identity(&self) -> &Self { self }
}
enum Program { Identity }
impl Program {
    fn class(self) {}
    // The sole numerical primitive here is the identity transformation.
    fn execute(self, projection: projection::Projection<'_>, keys: &[&Key]) -> Vec<V> {
        let w = projection.weight;
        assert_eq!(w, binding(PREDICT, None, INPUT_VOCABULARY));
        assert_eq!(projection.through, w.off + w.len);
        assert_eq!(projection.consumers, keys.len());
        projection.db.receipt.stream += keys.len() as u64;
        keys.iter()
            .map(|key| match key {
                Key::Dense(v) => v.as_ref().clone(),
                _ => unreachable!(),
            })
            .collect()
    }
}
struct Operand {
    weight: Weight,
    through: usize,
}
impl From<Weight> for Operand {
    fn from(weight: Weight) -> Self {
        Self {
            weight,
            through: weight.off + weight.len,
        }
    }
}
mod projection {
    use super::*;
    pub enum Delivery<'a> {
        Reduce(usize, &'a mut dyn FnMut(usize, &[f32])),
    }
    impl Projection<'_> {
        pub fn consume<C: 'static>(self, keys: &[&Key], delivery: Delivery<'_>) {
            assert_eq!(std::any::TypeId::of::<C>(), std::any::TypeId::of::<packed::Identity>());
            let Delivery::Reduce(bound, emit) = delivery;
            let mut start = 0;
            let values = Program::Identity.execute(self, keys);
            for rows in values[0].chunks(bound) {
                emit(start, rows);
                start += rows.len();
            }
        }
    }
    pub struct Projection<'a> {
        pub db: &'a mut Store,
        pub weight: Weight,
        pub through: usize,
        pub consumers: usize,
    }
}
#[derive(Default)]
struct Arena(usize, usize);
impl Arena {
    fn settle(&mut self) {
        self.1 += 1;
    }
    fn discretionary(&self) -> usize {
        self.0
    }
}
#[derive(Default)]
struct Price;
impl Price {
    fn worth(&self, size: usize, ticks: u64) -> bool {
        size > 0 && ticks > 0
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
    reduced: usize,
    reduction_ticks: u64,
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
impl Frontier<'_> {
    fn new(db: &mut Store) -> Frontier<'_> {
        Frontier {
            db,
            reserve: 0,
            history_charge: 0,
            composing: false,
        }
    }
    fn plan(
        &self,
        w: [Weight; 1],
        mode: demand::Selection,
        inputs: [Option<&[&Packet]>; 1],
    ) -> [Operand; 1] {
        assert_eq!(mode.extent(w[0].off, w[0].len, 1, 0), (w[0].off, w[0].len));
        assert_eq!(inputs[0].unwrap().len(), 1);
        w.map(Operand::from)
    }
}
include!("../.local/system/resolution.rs");
fn ticks() -> u64 {
    0
}
macro_rules! report { ($($args:tt)*)=>{{let _=format!($($args)*);}} }
include!(env!("OBSERVE_METHOD"));

fn begin() -> lifecycle::State {
    let mut s = lifecycle::State::default();
    s.activate();
    s.open();
    s.begin_work();
    s
}
#[test]
fn reuse_exact_evidence_and_delivery() {
    let mut store = Store {
        arena: Arena(usize::MAX, 0),
        ..Store::default()
    };
    let mut requests = 0;
    for pass in 0..2 {
        for (i, (x, expected)) in [
            (vec![-0., 0., -1., -2.], 0),
            (vec![f32::MIN, f32::MAX, -1., f32::MAX], 1),
            (vec![0., 0., -1., -2.], 0),
            (vec![-1., -2., -3., 0.], 3),
        ]
        .into_iter()
        .enumerate()
        {
            let mut life = begin();
            let mut emitted = vec![];
            let actual = Sequence::predict(
                &mut Frontier::new(&mut store),
                &x,
                i + 1,
                &mut life,
                |bytes| emitted.push(bytes.to_vec()),
            );
            assert_eq!(life, lifecycle::State::Active);
            life.settle(true);
            let digest = blake3::hash(&x.iter().flat_map(|n| n.to_le_bytes()).collect::<Vec<_>>());
            let proof = store
                .products
                .get::<reuse::Scores>(Operator::Observation(INPUT_VOCABULARY), &Packet::new(&x).0)
                .unwrap();
            assert_eq!(&proof.digest, digest.as_bytes());
            assert_eq!(proof.winner, expected);
            let visible = (!lex::end(expected)).then_some(expected);
            assert_eq!(actual, visible);
            assert_eq!(
                emitted,
                visible.map(lex::piece).into_iter().collect::<Vec<_>>()
            );
            requests += 1;
            let receipt = &store.receipt;
            assert_eq!((receipt.demands, receipt.consumers), (requests, requests));
            assert_eq!(
                receipt.required_bytes,
                requests * binding(PREDICT, None, INPUT_VOCABULARY).len
            );
            assert_eq!(receipt.reduced, store.products.inventory().0 * x.len());
            assert_eq!(receipt.reused, requests - store.products.inventory().0);
            assert_eq!(
                receipt.skipped_bytes,
                receipt.reused * binding(PREDICT, None, INPUT_VOCABULARY).len
            );
            if pass == 0 {
                assert_eq!(store.products.inventory().0, requests)
            }
        }
    }
}
#[test]
fn refuse_invalid_before_delivery() {
    for x in [
        vec![],
        vec![0.],
        vec![1., 2., 3., 0.],
        vec![1., 2., f32::NAN, 0.],
        vec![1., f32::INFINITY, 2., 0.],
    ] {
        let mut store = Store {
            arena: Arena(usize::MAX, 0),
            ..Store::default()
        };
        let mut life = begin();
        let mut emitted = false;
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            Sequence::predict(&mut Frontier::new(&mut store), &x, 1, &mut life, |_| {
                emitted = true
            })
        }))
        .is_err());
        assert!(!emitted);
    }
}
#[test]
fn stable_order() {
    let domain = [f32::MIN, -0., 0., f32::from_bits(1), f32::MAX];
    for length in 1..=5 {
        for mut code in 0..domain.len().pow(length) {
            let values: V = (0..length)
                .map(|_| {
                    let v = domain[code % domain.len()];
                    code /= domain.len();
                    v
                })
                .collect();
            let first = values
                .iter()
                .position(|x| values.iter().all(|v| x >= v))
                .unwrap();
            assert_eq!(selection::winner(&values), first);
        }
    }
}

#[test]
fn partition_and_restore_in_order() {
    let w = binding(PREDICT, None, INPUT_VOCABULARY);
    let op = Operator::Matrix(w.off);
    let values: Vec<_> = (0..w.rows).map(|n| vec![n as f32; w.rows]).collect();
    let packets: Vec<_> = values.iter().map(Packet::new).collect();
    let keys: Vec<_> = packets.iter().map(|p| &p.0).collect();
    for mask in 0usize..1 << keys.len() {
        let mut db = Store {
            arena: Arena(usize::MAX, 0),
            ..Store::default()
        };
        let mut f = Frontier::new(&mut db);
        let (known, missing): (Vec<_>, Vec<_>) = keys
            .iter()
            .copied()
            .enumerate()
            .partition(|(i, _)| mask & (1 << i) != 0);
        if !known.is_empty() {
            let seed: Vec<_> = known.iter().map(|(_, p)| *p).collect();
            f.resolve(op, &seed, w.rows, w.len, |f, x| f.evaluate(w.into(), x));
        }
        let output = f.resolve(op, &keys, w.rows, w.len, |f, x| {
            assert!(!missing.is_empty());
            assert!(x.iter().copied().eq(missing.iter().map(|(_, p)| *p)));
            f.evaluate(w.into(), x)
        });
        assert_eq!(output, values);
        assert_eq!(f.db.receipt.stream, keys.len() as u64);
        assert_eq!(f.db.receipt.reused, known.len());
        f.db.products.settle(0);
        assert_eq!(f.db.products.charged, 0);
        f.reserve = f.db.arena.discretionary();
        assert_eq!(
            f.resolve(op, &keys, w.rows, w.len, |f, x| f.evaluate(w.into(), x)),
            values
        );
        assert_eq!(f.db.products.charged, 0);
        assert_eq!(f.db.receipt.stream, 2 * keys.len() as u64);
    }
}

#[test]
fn contraction_and_reservations() {
    let w = binding(PREDICT, None, INPUT_VOCABULARY);
    let value = vec![1.; w.rows];
    let packet = Packet::new(&value);
    // Derive the required marginal budget from the actual physical
    // product. Admit exactly that amount, then retire it under pressure.
    let key = &packet.0;
    let mut probe = reuse::Products::default();
    assert!(probe.retain(
        Operator::Matrix(w.off),
        key,
        &value,
        1,
        usize::MAX,
        |_, _| true
    ));
    let charge = probe.charged;
    let reserve = w.len;
    let history = size_of_val(value.as_slice());
    for room in [0, charge - 1, charge, charge + 1] {
        let mut store = Store {
            arena: Arena(reserve + history + room, 0),
            ..Store::default()
        };
        {
            let mut f = Frontier::new(&mut store);
            f.reserve = reserve;
            f.history_charge = history;
            assert_eq!(f.product_budget(), room);
            let keep = usize::from(room >= charge);
            for _ in 0..2 {
                assert_eq!(f.contract(w.into(), &[key], 2), [value.clone()]);
            }
            assert_eq!(f.db.products.charged, charge * keep);
            assert_eq!(f.db.receipt.reused, keep);
            assert_eq!(f.db.receipt.retained, keep);
            assert_eq!(f.db.receipt.skipped_bytes, keep * w.len);
            // A composing consumer already owns the enclosing operation.
            // It still owes the numerical product and all delivery charges.
            f.composing = true;
            assert_eq!(f.contract(w.into(), &[key], 2), [value.clone()]);
            let r = &f.db.receipt;
            assert_eq!(
                (r.demands, r.consumers, r.required_bytes),
                (6, 3, 6 * w.len)
            );
            assert_eq!(
                (r.projections, r.streamed_bytes),
                (3 - keep, (3 - keep) * w.len)
            );
            assert_eq!(r.stream, (3 - keep) as u64);
            assert_eq!(f.db.arena.1, 0);
            f.history_charge = f.db.arena.discretionary();
            assert_eq!(f.product_budget(), 0);
        }
        assert_eq!(store.products.charged, 0);
        assert_eq!(store.arena.1, 1);
    }
}

#[test]
fn distinct_operations_and_order() {
    let w = binding(PREDICT, None, INPUT_VOCABULARY);
    let mut db = Store {
        arena: Arena(usize::MAX, 0),
        ..Store::default()
    };
    let mut f = Frontier::new(&mut db);
    let value = vec![0.; w.rows];
    let p = Packet::new(&value);
    let keys = [&p.0];
    let matrix = f.contract(w.into(), &keys, 1);
    let op = Operator::Mixture(w.off);
    let changed = vec![vec![1.; w.rows]];
    let actual = f.resolve(op, &keys, w.rows, 0, |f, x| {
        assert_eq!(x.len(), 1);
        f.db.receipt.stream += 1;
        changed.clone()
    });
    assert_ne!(matrix, actual);
    let again: Vec<V> = f.resolve(op, &keys, w.rows, 0, |_, _| {
        panic!("mixture was already established")
    });
    assert_eq!(again, changed);
    assert_eq!(matrix, f.contract(w.into(), &keys, 1));
    assert_eq!(f.db.products.inventory().0, 1);
    assert_eq!((f.db.receipt.reused, f.db.receipt.mixtures), (1, 1));
}

#[path = "backing_ledger.rs"]
mod backing_ledger;
