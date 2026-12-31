// Independent finite-state workload. The real sequence, path store,
// recording and restoration code run against an ordered integer state.
// Each accepted token doubles the state and adds a symbol. Readout is
// cyclic, so many distinct histories have equal immediate observations.
extern crate alloc;
#[path = "../../inputs/products/lifecycle.rs"]
mod lifecycle;
#[allow(dead_code)]
mod protocol {
    include!("../.local/system/protocol.rs");
}
#[path = "../src/paths.rs"]
mod paths;
type V = Vec<f32>;
const STAGES: &[()] = &[()];
const CONTEXT: usize = 9;
const STREAMS: usize = 2;
const HEAD: usize = 2;
const HEAD_PORTS: usize = 3;
const EMBED: usize = 4;
const INPUT_EMBEDDING: usize = 5;
const ADVANCE_WORKSPACE: usize = 2;
const OBSERVE_WORKSPACE: usize = 3;
mod context {
    thread_local! {pub static WIDTH:std::cell::Cell<usize>=const{std::cell::Cell::new(1)};}
    use super::{ADVANCE_WORKSPACE, OBSERVE_WORKSPACE};
    include!("../.local/system/grants.rs");
    pub fn prepare<'a>(n: usize, limit: usize, _: usize, _: usize, _: impl ExactSizeIterator<Item=&'a mut Vec<f32>>) -> Result<Grant, &'static str> {
        assert_eq!(initial_extent(false, 0, 0), Ok(0));
        cover(n, limit, WIDTH.get() * OBSERVE_WORKSPACE, 0, 0)
    }
    pub fn position_workspace() -> usize {
        super::OBSERVE_WORKSPACE
    }
}
#[derive(Default, Debug)]
struct State { value: usize, memory: V }
struct Sequence {
    readout: Option<V>,
    states: Vec<State>,
    history: Vec<usize>,
}
#[derive(Default)]
struct Archive {
    cursor: usize,
}
#[derive(Default)]
struct Receipt {
    fills: usize,
    replay_ticks: u64,
}
#[derive(Default)]
struct Price(bool);
impl Price {
    fn worth(&self, _: usize, _: u64) -> bool {
        self.0
    }
}
#[derive(Default)]
struct Store {
    archive: Archive,
    paths: paths::Paths<Step>,
    receipt: Receipt,
    price: Price,
    request: usize,
    position: usize,
    space: usize,
    stop: Option<usize>,
    advanced: usize,
    replayed: usize,
    observed: Vec<(usize, usize)>,
}
struct Step(Option<(usize, usize)>);
impl Step {
    const CHARGE: usize = core::mem::size_of::<Self>();
    fn new() -> Self {
        Self(None)
    }
    fn check(&self) {
        assert!(self.0.is_some())
    }
    fn apply(&self, f: &mut Frontier<'_>, states: &mut [State], pos: usize, remaining: usize) {
        let (prior, id) = self.0.unwrap();
        assert!(remaining > 0);
        assert_eq!(states[0].value, prior);
        assert_eq!(f.db.position, pos);
        states[0].value = 2 * prior + id;
        f.db.replayed += 1;
    }
}
fn budget(db: &Store, reserve: usize, history: usize) -> usize {
    db.space.saturating_sub(reserve).saturating_sub(history)
}
struct Frontier<'a> {
    db: &'a mut Store,
    reserve: usize,
    history_charge: usize,
    claims: Vec<()>,
    capture: Vec<Step>,
}
impl<'a> Frontier<'a> {
    fn new(db: &'a mut Store) -> Self {
        Self {
            db,
            reserve: 0,
            history_charge: 0,
            claims: vec![],
            capture: vec![],
        }
    }
    fn table(&mut self, _: (), ids: &[usize]) -> Vec<V> {
        assert!(!ids.is_empty());
        self.db.advanced += ids.len();
        ids.iter().map(|&id| vec![id as f32]).collect()
    }
}
fn binding(grant: usize, layer: Option<usize>, operand: usize) {
    assert_eq!((grant, layer, operand), (EMBED, None, INPUT_EMBEDDING));
}
struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>, usize);
impl Layer<'_, '_> {
    fn mix(&mut self, hidden: &[V], port: usize) -> (Vec<V>, ()) {
        assert!(self.0.db.position < CONTEXT);
        assert_eq!((self.1, self.2, port), (None, HEAD, HEAD_PORTS));
        (hidden.to_vec(), ())
    }
}
fn ticks() -> u64 {
    0
}
macro_rules! report { ($($args:tt)*)=>{let _=format_args!($($args)*);} }
include!(env!("RECORD_METHODS"));
include!(env!("RESTORE_METHOD"));
include!(env!("BRANCH_METHODS"));
impl Sequence {
    fn traverse(&mut self, f: &mut Frontier<'_>, hidden: &mut [V], _: bool) {
        let s = &mut self.states[0].value;
        for (i, row) in hidden.iter_mut().enumerate() {
            let id = self.history[f.db.position + i];
            assert_eq!(*row, vec![id as f32; STREAMS]);
            if let Some(step) = f.capture.get_mut(i) {
                step.0 = Some((*s, id));
            }
            *s = *s * 2 + id;
            *row = vec![*s as f32];
        }
    }
    fn predict(
        f: &mut Frontier<'_>,
        view: &V,
        pos: usize,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
    ) -> Option<usize> {
        assert_eq!(life, &lifecycle::State::Running);
        assert_eq!(pos, f.db.position + 1);
        let full = view[0] as usize;
        f.db.observed.push((pos, full));
        life.confirm_work();
        if f.db.stop == Some(pos) {
            return None;
        }
        let id = full % 3 + 1;
        emit(&[id as u8]);
        Some(id)
    }
}
// Closed form, evaluated from the original prefix on each observation.
fn exact(history: &[usize]) -> usize {
    history
        .iter()
        .rev()
        .enumerate()
        .map(|(offset, id)| id << offset)
        .sum()
}
struct Client {
    db: Store,
    seq: Sequence,
    life: lifecycle::State,
}
impl Client {
    fn new(space: usize) -> Self {
        let mut life = lifecycle::State::default();
        life.activate();
        Self {
            db: Store {
                space,
                price: Price(true),
                ..Store::default()
            },
            seq: Sequence::new(),
            life,
        }
    }
    fn request(&mut self, ids: &[usize], limit: Option<usize>) -> (usize, usize, bool) {
        self.db.request += 1;
        self.db.observed.clear();
        let mut text = vec![];
        self.life.open();
        let result = self
            .seq
            .complete(&mut self.db, ids, limit, &mut self.life, |b| {
                text.extend_from_slice(b)
            })
            .unwrap();
        assert_eq!(self.life, lifecycle::State::Active);
        self.life.settle(true);
        let mut history = ids.to_vec();
        let mut ended = false;
        let mut expected = vec![];
        let mut views = vec![];
        for _ in 0..limit.unwrap_or(CONTEXT - ids.len() + 1) {
            let total = exact(&history);
            views.push((history.len(), total));
            if self.db.stop == Some(history.len()) {
                ended = true;
                break;
            }
            let id = total % 3 + 1;
            expected.push(id as u8);
            history.push(id);
        }
        assert_eq!(
            self.db.observed, views,
            "request {} input {ids:?}",
            self.db.request
        );
        assert_eq!(text, expected);
        assert_eq!(result.0 + result.1, ids.len());
        assert_eq!(result.2, ended);
        assert_eq!(self.seq.states[0].value, exact(&self.seq.history));
        assert!(self.db.paths.bytes <= self.db.space);
        result
    }
}
#[test]
fn all_short_branches() {
    let mut inputs = vec![];
    for n in 1..=4 {
        for bits in 0..(1 << n) {
            inputs.push(
                (0..n)
                    .map(|i| 1 + ((bits >> i) & 1))
                    .collect::<Vec<usize>>(),
            );
        }
    }
    for width in [1, 3, CONTEXT] {
        context::WIDTH.set(width);
        for slots in [0, 1, 3, 2 * CONTEXT] {
            for a in &inputs {
                for b in &inputs {
                    let mut c = Client::new(OBSERVE_WORKSPACE + slots * Step::CHARGE);
                    c.request(a, Some(3));
                    c.request(b, Some(2));
                    c.request(a, Some(4));
                    c.request(b, Some(1));
                }
            }
        }
    }
}
#[test]
fn detached_reuse_then_unresolved_suffix() {
    let mut c = Client::new(4096);
    let original = [1, 2, 3];
    c.request(&original, Some(4));
    c.request(&[3, 2, 1], Some(1));
    let old = c.seq.history.clone();
    let fresh = c.db.advanced;
    assert_eq!(c.request(&original, Some(4)), (3, 0, false));
    assert_eq!(c.seq.history, old);
    assert_eq!(c.db.advanced, fresh);
    assert_eq!(c.db.replayed, 0);
    c.request(&original, Some(5));
    assert_eq!(c.db.replayed, 6);
    assert_eq!(c.db.advanced, fresh + 1);
    c.db.stop = Some(4);
    assert_eq!(c.request(&original, None), (3, 0, true));
    assert_eq!(c.db.advanced, fresh + 1);
    assert_eq!(c.db.replayed, 6);
}
#[test]
fn full_domain_and_preflight_refusal() {
    let mut c = Client::new(4096);
    c.request(&[1], None);
    let old = c.seq.history.clone();
    let durable = c.db.paths.len();
    assert_eq!(old.len(), CONTEXT);
    c.request(&old, None);
    assert_eq!(c.db.advanced, CONTEXT);
    for (ids, limit) in [
        (vec![], None),
        (vec![1], Some(0)),
        (vec![1; CONTEXT], Some(2)),
        (vec![1; CONTEXT + 1], None),
    ] {
        c.life.open();
        assert_eq!(
            c.seq
                .complete(&mut c.db, &ids, limit, &mut c.life, |_| panic!()),
            Err("context exhausted")
        );
        assert_eq!(c.life, lifecycle::State::Active);
        c.life.settle(false);
        assert_eq!(c.seq.history, old);
        assert_eq!(c.db.paths.len(), durable);
    }
}
#[test]
fn direct_successor_without_a_path_lease() {
    let mut c = Client::new(0);
    c.life.open();
    let mut bytes = vec![];
    let result = c.seq.infer(&mut c.db, &[1, 2], 1, &mut c.life, |b| {
        bytes.extend_from_slice(b)
    });
    assert_eq!((bytes, result), (vec![2], Ok(Some(2))));
    assert_eq!(c.life, lifecycle::State::Active);
    assert_eq!(c.db.paths.len(), 0);
}

#[test]
fn refused_work_preserves_causal_state_and_borrowed_paths() {
    let mut c = Client::new(usize::MAX);
    c.request(&[1, 2], Some(1));
    let paths = c.db.paths.len();
    assert!(paths > 0);
    context::WIDTH.set(0);
    // A satisfied numerical prefix requires no new transition.
    c.request(&[1, 2], Some(1));
    c.life.open();
    let history = c.seq.history.clone();
    let readout = c.seq.readout.clone();
    let observed = c.db.observed.clone();
    for (ids, limit) in [(&[1, 2, 3][..], 1), (&[2, 1], 1), (&[1, 2], 2)] {
        assert_eq!(
            c.seq
                .complete(&mut c.db, ids, Some(limit), &mut c.life, |_| unreachable!()),
            Err("capacity")
        );
        assert_eq!(c.seq.history, history);
        assert_eq!(c.seq.readout, readout);
        assert_eq!(c.db.observed, observed);
        assert_eq!(c.db.paths.len(), paths);
        assert_eq!(c.life, lifecycle::State::Active);
    }
    assert_eq!(
        c.seq
            .infer(&mut c.db, &[3], 1, &mut c.life, |_| unreachable!()),
        Err("capacity")
    );
    assert_eq!(c.seq.history, history);
    c.life.settle(false);
    context::WIDTH.set(1);
    c.request(&[1, 2, 3], Some(1));
}

#[test]
fn interior_without_readout_must_pay_for_observation() {
    let mut c = Client::new(usize::MAX);
    context::WIDTH.set(3);
    c.request(&[1, 2, 3], Some(1));
    assert_eq!(c.db.paths.len(), 3);
    let old = c.seq.history.clone();
    let advanced = c.db.advanced;
    context::WIDTH.set(0);
    c.life.open();
    assert_eq!(
        c.seq.complete(&mut c.db, &[1,2], Some(1), &mut c.life, |_| unreachable!()),
        Err("capacity")
    );
    assert_eq!(c.db.replayed, 0);
    assert_eq!(c.db.advanced, advanced);
    assert_eq!(c.seq.history, old);
    c.life.settle(false);
    context::WIDTH.set(1);
    assert_eq!(c.request(&[1,2], Some(1)), (1, 1, false));
    assert_eq!(c.db.replayed, 1);
    assert_eq!(c.db.advanced, advanced+1);
}
