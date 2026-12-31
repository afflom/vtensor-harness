// Physical event sinks. Invoke the compiled traversal directly, including
// both output modes, each state arm and a failed predecessor effect.
#![allow(dead_code)]
extern crate alloc;
#[path = "../src/paths.rs"]
mod paths;
type V = usize;
type State = Vec<usize>;
type Phase = std::ops::Range<usize>;
trait Domain {
    fn domain(_: (), span: Phase) -> Vec<Phase> {
        vec![span]
    }
}
impl Domain for Phase {}
const ATTENTION_THETA: () = ();
const ATTENTION_PORTS: () = ();
struct Sequence {
    states: Vec<State>,
    history: Vec<usize>,
}
struct StageFrame<'a> {
    phases: &'a [Phase],
    hidden: &'a mut [V],
    state: &'a mut State,
    history: &'a [usize],
    outputs: usize,
}
#[derive(Default)]
struct Receipt {
    omitted: usize,
}
#[derive(Default)]
struct Db {
    position: usize,
    receipt: Receipt,
}
struct Frontier<'a> {
    db: Db,
    effects: &'a mut Vec<(usize, usize, usize)>,
}
struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>);

struct Step(usize, bool);
impl Step {
    fn apply(&self, f: &mut Frontier<'_>, states: &mut [State], pos: usize, left: usize) {
        assert_eq!(f.db.position, pos);
        assert!(self.1);
        for state in states {
            state.push(self.0)
        }
        f.effects.push((pos, self.0, left));
    }
}

impl Layer<'_, '_> {
    fn condition(&mut self, xs: &mut [V], history: &[usize], state: &mut State) {
        assert!(STAGES[self.1.unwrap()].1);
        assert_eq!(state.len() + xs.len(), history.len());
        for x in xs {
            *x += 1;
        }
    }
    fn mix(&self, xs: &[V], _: ()) -> (Vec<V>, Vec<V>) {
        (xs.to_vec(), xs.to_vec())
    }
    fn recurrent(&self, xs: &[V], s: &mut State, skip: usize) -> Vec<V> {
        assert!(STAGES[self.1.unwrap()].2);
        s.extend(xs);
        xs[skip..].to_vec()
    }
    fn attention(
        &self,
        xs: &[V],
        s: &mut State,
        off: usize,
        skip: usize,
        phases: &[Phase],
    ) -> Vec<V> {
        assert!(!STAGES[self.1.unwrap()].2);
        assert_eq!(s.len(), off);
        assert_eq!(phases, &[off..off + xs.len()]);
        s.extend(xs);
        xs[skip..].to_vec()
    }
    fn observe(&mut self, stage: StageFrame<'_>, visible: bool) {
        let (frame, x, gates) = self.prepare_attention(stage);
        assert_eq!(x, gates);
        let (frame, ys) = self.advance_state(frame, x);
        assert_eq!(visible, !ys.is_empty());
        self.0
            .effects
            .push((self.1.unwrap(), frame.history.len(), ys.len()));
    }
}
macro_rules! stage_output {
    ($host:ident,$frame:expr) => {
        Layer($host.0, $host.1).observe($frame, true)
    };
}
macro_rules! state_only {
    ($host:ident,$frame:expr) => {
        Layer($host.0, $host.1).observe($frame, false)
    };
}
include!(env!("ORDERED_WALK"));

fn sequence(prior: &[usize]) -> Sequence {
    Sequence {
        history: prior.to_vec(),
        states: vec![prior.to_vec(); STAGES.len()],
    }
}

#[test]
fn preimages() {
    for last in 1..=17 {
        for start in 0..last {
            let prior = (0..start).collect::<Vec<_>>();
            for predict in [false, true] {
                let mut seq = sequence(&prior);
                seq.history.extend(start..last);
                let mut events = vec![];
                let mut rows = (start..last).collect::<Vec<_>>();
                let mut f = Frontier {
                    db: Db::default(),
                    effects: &mut events,
                };
                seq.traverse(&mut f, &mut rows, predict);
                assert_eq!(f.db.receipt.omitted, last - start - usize::from(predict));
                let mut expected = vec![];
                let mut granted = 0;
                for &(i, conditional, _) in STAGES {
                    granted += usize::from(conditional);
                    let demand = if i + 1 < STAGES.len() {
                        last - start
                    } else {
                        usize::from(predict)
                    };
                    expected.push((i, last, demand));
                    assert_eq!(
                        seq.states[i],
                        prior
                            .iter()
                            .copied()
                            .chain((start..last).map(|n| n + granted))
                            .collect::<Vec<_>>()
                    );
                }
                assert_eq!(events, expected);
            }
        }
    }
}

#[test]
fn branch() {
    let mut paths = paths::Paths::default();
    for ids in [vec![1, 1, 2, 1], vec![1, 2, 1], vec![3, 1, 2, 1], vec![]] {
        let mut nodes = vec![paths::ROOT];
        for &t in &ids {
            nodes.push(paths.publish(*nodes.last().unwrap(), t, Step(t, true), None, 0, 0));
        }
        for (i, &anchor) in nodes.iter().enumerate() {
            let mut seq = sequence(&ids[..i]);
            let mut events = vec![];
            let mut f = Frontier {
                db: Db::default(),
                effects: &mut events,
            };
            let n = seq.restore_path(&mut f, &paths, &ids, anchor, *nodes.last().unwrap());
            assert_eq!(seq.history, ids);
            assert_eq!(n, ids.len() - i);
            assert_eq!(
                events,
                (i..ids.len())
                    .map(|p| (p, ids[p], ids.len() - p))
                    .collect::<Vec<_>>()
            );
            assert!(seq.states.iter().all(|s| s == &ids));
        }
    }
}

#[test]
fn unpublished() {
    let mut paths = paths::Paths::default();
    let a = paths.publish(paths::ROOT, 2, Step(2, true), None, 0, 0);
    let b = paths.publish(a, 2, Step(2, false), None, 0, 0);
    for (input, tip) in [([2, 2], b), ([2, 3], b), ([3, 2], b)] {
        let mut seq = sequence(&[2]);
        let mut effects = vec![];
        let mut f = Frontier {
            db: Db::default(),
            effects: &mut effects,
        };
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            seq.restore_path(&mut f, &paths, &input, a, tip)
        }))
        .is_err());
        assert_eq!(seq.history, [2]);
        assert!(effects.is_empty());
    }
}
