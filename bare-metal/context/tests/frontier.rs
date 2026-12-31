// Drive the linked projection with observable, independent primitive effects.
#[path = "../../inputs/products/lifecycle.rs"]
mod lifecycle;
#[allow(dead_code)]
mod protocol {
    include!("../.local/system/protocol.rs");
}
mod context {
    thread_local! {pub static CAPACITY: std::cell::Cell<usize> = const { std::cell::Cell::new(1) };}
    thread_local! {pub static GRANTS: std::cell::RefCell<std::collections::VecDeque<usize>> =
    const { std::cell::RefCell::new(std::collections::VecDeque::new()) };}
    pub struct Grant {pub held:usize}
    impl Grant {
        pub fn width(&self, _: usize) -> usize {
            batch()
        }
    }
    fn batch() -> usize {
        GRANTS
            .with_borrow_mut(|q| q.pop_front())
            .unwrap_or_else(|| CAPACITY.get())
    }
}
type V = Vec<usize>;
const STAGES: &[()] = &[(), (), ()];
const CONTEXT: usize = 37;
const STREAMS: usize = 3;
const HEAD: usize = 7;
const HEAD_PORTS: usize = 11;
const EMBED: usize = 13;
const INPUT_EMBEDDING: usize = 17;
const OBSERVE_WORKSPACE: usize = 29;
const ADVANCE_WORKSPACE: usize = 23;

#[derive(Default)]
struct State(usize);
struct Sequence {
    readout: Option<V>,
    states: Vec<State>,
    history: Vec<usize>,
}
#[derive(Default)]
struct Receipt {
    fills: usize,
}
#[derive(Default)]
struct Store {
    receipt: Receipt,
    position: usize,
    visits: Vec<(usize, usize, bool)>,
    stop: Option<usize>,
    outputs: Vec<usize>,
}
struct Frontier<'a> {
    db: &'a mut Store,
    reserve: usize,
    claims: V,
}
fn binding(a: usize, b: Option<usize>, c: usize) {
    assert_eq!((a, b, c), (EMBED, None, INPUT_EMBEDDING));
}
impl<'a> Frontier<'a> {
    fn new(db: &'a mut Store) -> Self {
        Self {
            db,
            reserve: 0,
            claims: vec![],
        }
    }
    fn table(&mut self, _: (), ids: &[usize]) -> Vec<V> {
        self.db.receipt.fills += ids.len();
        ids.iter().map(|&id| vec![id]).collect()
    }
}
struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>, usize);
impl Layer<'_, '_> {
    fn mix(&mut self, rows: &[V], port: usize) -> (Vec<V>, ()) {
        assert_eq!((self.1, self.2, port), (None, HEAD, HEAD_PORTS));
        assert_eq!(rows.len(), 1);
        assert_eq!(self.0.db.position + 1, self.0.db.receipt.fills);
        (vec![vec![rows[0][0] + 1]], ())
    }
}
struct Recording<'a>(&'a mut Vec<(V, Option<V>)>);
impl Recording<'_> {
    fn begin(&self, f: &mut Frontier<'_>, count: usize, predict: bool) {
        f.claims = vec![count, predict as usize];
    }
    fn confirm(&mut self, f: &mut Frontier<'_>, ids: &[usize], view: Option<&V>, _: u64) {
        if !ids.is_empty() {
            assert_eq!(f.claims, [ids.len(), view.is_some() as usize]);
        }
        self.0.push((ids.to_vec(), view.cloned()));
    }
}
fn ticks() -> u64 {
    0
}
macro_rules! report { ($($args:tt)*)=>{let _=format_args!($($args)*);} }
impl Sequence {
    fn traverse(&mut self, f: &mut Frontier<'_>, rows: &mut [V], predict: bool) {
        let first = f.db.position;
        assert_eq!(first + rows.len(), self.history.len());
        assert_eq!(
            f.reserve,
            rows.len()
                * if predict {
                    OBSERVE_WORKSPACE
                } else {
                    ADVANCE_WORKSPACE
                }
        );
        assert_eq!(self.states.len(), STAGES.len());
        assert!(self.readout.is_none());
        for s in &mut self.states {
            assert_eq!(s.0, first);
            s.0 += rows.len();
        }
        for (i, row) in rows.iter_mut().enumerate() {
            assert_eq!(*row, vec![self.history[first + i]; STREAMS]);
            row[0] = self.history[..=first + i].iter().sum();
        }
        f.db.visits.push((first, rows.len(), predict));
    }
    fn predict(
        f: &mut Frontier<'_>,
        row: &V,
        pos: usize,
        life: &mut lifecycle::State,
        mut emit: impl FnMut(&[u8]),
    ) -> Option<usize> {
        assert_eq!(f.db.position + 1, pos);
        assert_eq!(life, &lifecycle::State::Running);
        life.confirm_work();
        if f.db.stop == Some(pos) {
            return None;
        }
        f.db.outputs.push(pos);
        let id = row[0] % 251;
        emit(&[id as u8]);
        Some(id)
    }
}
include!(env!("SUFFIX_METHODS"));

fn live() -> lifecycle::State {
    let mut s = lifecycle::State::default();
    s.activate();
    s.open();
    s
}
#[test]
fn ordered_suffix_and_feedback() {
    for n in 1..=12 {
        let input: V = (1..=n).collect();
        for cap in 1..=n + 1 {
            context::CAPACITY.set(cap);
            for limit in 1..=5 {
                for stop in 0..=limit {
                    let (mut life, mut seq, mut db) = (live(), Sequence::new(), Store::default());
                    db.stop = Some(n + stop);
                    let (mut log, mut bytes) = (vec![], vec![]);
                    let answer = seq.generate(
                        context::Grant {held:0},
                        &mut db,
                        &input,
                        limit,
                        &mut life,
                        |b| bytes.extend_from_slice(b),
                        Some(&mut Recording(&mut log)),
                    );
                    let mut history = input.clone();
                    let mut expected = vec![];
                    for i in 0..stop {
                        let id = (history.iter().sum::<usize>() + 1) % 251;
                        expected.push(id as u8);
                        if i + 1 < limit {
                            history.push(id);
                        }
                    }
                    assert_eq!(
                        answer,
                        (stop == limit).then(|| *expected.last().unwrap() as usize)
                    );
                    assert_eq!(life, lifecycle::State::Active);
                    assert_eq!(bytes, expected);
                    assert_eq!(seq.history, history);
                    assert_eq!(db.receipt.fills, history.len());
                    assert_eq!(db.outputs, (n..n + stop).collect::<V>());
                    assert_eq!(log.len(), db.visits.len());
                    let mut cursor = 0;
                    for ((ids, view), (first, len, predict)) in log.iter().zip(db.visits) {
                        assert_eq!(first, cursor);
                        assert_eq!(len, if cursor < n { cap.min(n - cursor) } else { 1 });
                        cursor += len;
                        assert_eq!(ids, &history[first..cursor]);
                        assert_eq!(predict, cursor >= n);
                        assert_eq!(
                            *view,
                            predict.then(|| vec![history[..cursor].iter().sum::<usize>() + 1])
                        );
                    }
                    assert_eq!(cursor, history.len());
                }
            }
        }
    }
}
#[test]
fn retained_readout_and_independent_extension() {
    let (mut life, mut seq, mut db) = (live(), Sequence::new(), Store::default());
    let initial = seq.generate(context::Grant {held:0}, &mut db, &[2, 4], 1, &mut life, |_| {}, None);
    let mut log = vec![];
    assert_eq!(
        seq.generate(
            context::Grant {held:0},
            &mut db,
            &[],
            1,
            &mut life,
            |_| {},
            Some(&mut Recording(&mut log))
        ),
        initial
    );
    assert_eq!(log, [(vec![], Some(vec![7]))]);
    assert_eq!(db.receipt.fills, 2);
    assert_eq!(
        seq.generate(context::Grant {held:0}, &mut db, &[9], 1, &mut life, |_| {}, None),
        Some(16)
    );
    assert_eq!(db.receipt.fills, 3);
}
#[test]
fn invalid_initial_demand_has_no_effects() {
    for (ids, limit) in [(vec![], 1), (vec![1], 0), (vec![1; CONTEXT + 1], 1)] {
        let (mut life, mut seq, mut db) = (live(), Sequence::new(), Store::default());
        assert!(
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| seq.generate(
                context::Grant {held:0},
                &mut db,
                &ids,
                limit,
                &mut life,
                |_| {},
                None
            )))
            .is_err()
        );
        assert!(seq.history.is_empty() && db.outputs.is_empty() && db.visits.is_empty());
        assert_eq!(life, lifecycle::State::Active);
    }
}

#[test]
fn changing_grants_to_last_coordinate() {
    let (mut life, mut seq, mut db) = (live(), Sequence::new(), Store::default());
    context::GRANTS.with_borrow_mut(|q| q.extend([3, 1, 9, CONTEXT]));
    let id = seq.generate(
        context::Grant {held:0},
        &mut db,
        &vec![1; CONTEXT],
        1,
        &mut life,
        |_| {},
        None,
    );
    assert_eq!(id, Some(CONTEXT + 1));
    assert_eq!(
        db.visits,
        [
            (0, 3, false),
            (3, 1, false),
            (4, 9, false),
            (13, CONTEXT - 13, true)
        ]
    );
    assert_eq!(db.outputs, [CONTEXT]);
    assert_eq!(life, lifecycle::State::Active);
    assert_eq!(db.receipt.fills, CONTEXT);
    assert!(context::GRANTS.with_borrow(|q| q.is_empty()));
}
