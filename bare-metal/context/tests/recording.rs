// Execute the generated Step on instrumented state sinks. These record the
// exact operands crossing the numerical ABI. The full image tests evaluate
// the actual kernels separately.
#![allow(dead_code, non_camel_case_types)]
type V = Vec<f32>;
type f16 = u16;
struct Store {
    arena: Arena,
    products: Arena,
}
struct Arena {
    charged: usize,
}
impl Arena {
    fn discretionary(&self) -> usize {
        self.charged
    }
}
extern crate alloc;
#[path = "../src/paths.rs"]
mod paths;
struct Frontier<'a>(&'a mut Vec<usize>);
mod context {
    pub const KV: usize = 3;
    pub const ROW: usize = KV * 2;
}
const D: usize = 2;
const GROUPS: usize = 2;
const HEADS: usize = 4;
const INNER: usize = HEADS * D;
const KERNEL: usize = 3;
const H: usize = 5;
const STREAMS: usize = 3;
const EMBEDDING_KERNEL: usize = 3;
const EMBEDDING_NGRAM: usize = 2;
const ATTENTION_IDX: usize = 7;
const STAGES: [(usize, bool, bool); 6] = [
    (0, true, false),
    (1, false, true),
    (2, true, true),
    (3, false, false),
    (4, false, false),
    (5, true, false),
];
const EMBEDDING_LAYERS: [usize; 3] = [0, 2, 5];
const COMPRESSION: [usize; 6] = [0, 0, 0, 3, 0, 2];
const RESTORE: usize = 1;
const CHECK_DELTA: usize = 2;
const INPUT_RECURRENCE_KERNEL: usize = 3;
struct Dimension {
    n: usize,
}
fn binding(grant: usize, stage: Option<usize>, role: usize) -> Dimension {
    assert_eq!((grant, role), (CHECK_DELTA, INPUT_RECURRENCE_KERNEL));
    assert!(STAGES[stage.unwrap()].2);
    Dimension { n: KERNEL }
}
#[derive(Default)]
struct Log {
    count: usize,
    rows: Vec<(usize, Vec<u16>, Vec<u16>)>,
}
impl Log {
    fn push(&mut self, group: usize, k: &[u16], v: &[u16]) {
        self.rows.push((group, k.to_vec(), v.to_vec()));
        self.count += 1;
    }
}
#[derive(Default)]
struct State {
    ple: Vec<V>,
    history: Vec<V>,
    kv: Log,
    updates: Vec<(V, V, V)>,
    indices: Vec<V>,
}
struct Layer<'a, 'b>(&'a mut Frontier<'b>, Option<usize>, usize);
impl Layer<'_, '_> {
    fn visible(
        &mut self,
        index: &[f32],
        query: Option<()>,
        s: &mut State,
        pos: usize,
        output: bool,
        phases: &[()],
    ) {
        let i = self.1.unwrap();
        assert!(
            COMPRESSION[i] > 0
                && self.2 == RESTORE
                && query.is_none()
                && !output
                && phases.is_empty()
        );
        assert_eq!(s.kv.count, pos + 1);
        self.0 .0.push(i);
        s.indices.push(index.to_vec());
    }
}
fn restore_delta(_: &mut Frontier<'_>, s: &mut State, k: &[f32], d: &[f32], c: &[f32]) {
    s.updates.push((k.to_vec(), d.to_vec(), c.to_vec()));
}

include!(env!("RECORD_PROJECTION"));

fn values(i: usize, pos: usize, port: usize, n: usize) -> V {
    (0..n)
        .map(|j| (pos * 10000 + i * 1000 + port * 100 + j) as f32)
        .collect()
}
fn sample(pos: usize) -> Step {
    let mut step = Step::new();
    for (i, cond, rec) in STAGES {
        let row = |port, width| values(i, pos, port, width);
        if cond {
            step.record_condition(&row(0, H * STREAMS));
        }
        if rec {
            step.record_delta(
                row(1, 2 * GROUPS * D + INNER),
                row(2, GROUPS * D),
                row(3, INNER),
                row(4, HEADS),
            );
        } else {
            let index = if COMPRESSION[i] == 0 {
                vec![]
            } else {
                row(5, ATTENTION_IDX)
            };
            step.record_attention(
                &[pos as u16, i as u16, 0x8000],
                &[0xffff, 0x7e01, 0],
                &index,
            );
        }
    }
    step
}

#[test]
fn ordered_effects_and_reachable_suffixes() {
    let width = (EMBEDDING_KERNEL - 1) * EMBEDDING_NGRAM;
    for count in 0..=width + KERNEL {
        // Each bit denotes a replay boundary between successive positions.
        for cuts in 0..(1usize << count.saturating_sub(1)) {
            let mut states: Vec<_> = STAGES.map(|_| State::default()).into();
            let mut issued = vec![];
            for pos in 0..count {
                let step = sample(pos);
                step.check();
                let last = (pos..count - 1)
                    .find(|i| cuts & (1usize << i) != 0)
                    .unwrap_or(count - 1);
                step.apply(&mut Frontier(&mut issued), &mut states, pos, last + 1 - pos);
            }
            assert_eq!(issued, [3, 5].repeat(count));
            for (i, cond, rec) in STAGES {
                let s = &states[i];
                let suffix = |keep, port, n| {
                    (count.saturating_sub(keep)..count)
                        .map(|pos| values(i, pos, port, n))
                        .collect::<Vec<_>>()
                };
                assert_eq!(s.ple, suffix(if cond { width } else { 0 }, 0, H * STREAMS));
                assert_eq!(
                    s.history,
                    suffix(if rec { KERNEL - 1 } else { 0 }, 1, 2 * GROUPS * D + INNER)
                );
                assert_eq!(s.kv.count, if rec { 0 } else { count });
                assert_eq!(s.updates.len(), if rec { count } else { 0 });
                assert_eq!(
                    s.indices,
                    suffix(if COMPRESSION[i] > 0 { count } else { 0 }, 5, ATTENTION_IDX)
                );
                for pos in 0..count {
                    if rec {
                        assert_eq!(
                            s.updates[pos],
                            (
                                values(i, pos, 2, GROUPS * D),
                                values(i, pos, 4, HEADS),
                                values(i, pos, 3, INNER)
                            )
                        );
                    } else {
                        assert_eq!(
                            s.kv.rows[pos],
                            (
                                COMPRESSION[i].max(1),
                                vec![pos as u16, i as u16, 0x8000],
                                vec![0xffff, 0x7e01, 0]
                            )
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn exact_backing_charge() {
    fn held<T>(v: &Vec<T>) -> usize {
        if v.capacity() == 0 {
            return 0;
        }
        platform::region(size_of::<T>() * v.capacity(), align_of::<T>())
    }
    let step = sample(0);
    let mut total = held(&step.stages)
        + held(&step.conditioning)
        + held(&vec![0f32; H])
        + held(&Vec::<paths::Rank>::with_capacity(1))
        + held(&Vec::<paths::Node<Step>>::with_capacity(1));
    for v in &step.conditioning {
        total += held(v);
    }
    for change in &step.stages {
        total += match change {
            Change::Delta {
                raw,
                keys,
                corrections,
                decays,
            } => held(raw) + held(keys) + held(corrections) + held(decays),
            Change::Attention { row, index } => held(row) + held(index),
        };
    }
    assert_eq!(Step::CHARGE, total);
}

#[test]
fn refuse_inconsistent_products() {
    for i in 0..STAGES.len() {
        let mut sample = sample(0);
        match &mut sample.stages[i] {
            Change::Attention { index, .. } => index.push(0.),
            Change::Delta { keys, .. } => keys.clear(),
        }
        assert!(std::panic::catch_unwind(|| sample.check()).is_err());
    }
    let mut bad = sample(0);
    bad.stages.swap(0, 1);
    assert!(std::panic::catch_unwind(|| bad.check()).is_err());
    let mut bad = sample(0);
    bad.conditioning.pop();
    assert!(std::panic::catch_unwind(|| bad.check()).is_err());
}
