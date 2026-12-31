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
    fn kernel(self) -> Self {
        self
    }
    fn class(self) {}
}
#[derive(Default)]
struct Arena(usize);
impl Arena {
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
}
impl Frontier<'_> {
    fn new(db: &mut Store) -> Frontier<'_> {
        Frontier {
            db,
            reserve: 0,
            history_charge: 0,
        }
    }
    fn plan(
        &self,
        w: [Weight; 1],
        mode: demand::Selection,
        inputs: [Option<&[&Packet]>; 1],
    ) -> [Weight; 1] {
        assert_eq!(mode.extent(w[0].off, w[0].len, 1, 0), (w[0].off, w[0].len));
        assert_eq!(inputs[0].unwrap().len(), 1);
        w
    }
    fn evaluate(&mut self, w: Weight, keys: &[&Key]) -> Vec<V> {
        assert_eq!(w, binding(PREDICT, None, INPUT_VOCABULARY));
        self.db.receipt.stream += keys.len() as u64;
        keys.iter()
            .map(|k| match k {
                Key::Dense(x) => x.as_ref().clone(),
                _ => unreachable!(),
            })
            .collect()
    }
}
include!(env!("RESOLVE_METHOD"));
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
        arena: Arena(usize::MAX),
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
            arena: Arena(usize::MAX),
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
            arena: Arena(usize::MAX),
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
            f.resolve(op, &seed, w.rows, w.len, |f, x| f.evaluate(w, x));
        }
        let output = f.resolve(op, &keys, w.rows, w.len, |f, x| {
            assert!(!missing.is_empty());
            assert!(x.iter().copied().eq(missing.iter().map(|(_, p)| *p)));
            f.evaluate(w, x)
        });
        assert_eq!(output, values);
        assert_eq!(f.db.receipt.stream, keys.len() as u64);
        assert_eq!(f.db.receipt.reused, known.len());
        f.db.products.settle(0);
        assert_eq!(f.db.products.charged, 0);
        f.reserve = f.db.arena.discretionary();
        assert_eq!(
            f.resolve(op, &keys, w.rows, w.len, |f, x| f.evaluate(w, x)),
            values
        );
        assert_eq!(f.db.products.charged, 0);
        assert_eq!(f.db.receipt.stream, 2 * keys.len() as u64);
    }
}
