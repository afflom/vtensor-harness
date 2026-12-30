#![allow(dead_code)]
// Compile the same provider and board dispatch used by the firmware.
#[path = "../.local/products/rows.rs"]
mod rows;
pub use rows::*;
#[path = "../src/correction.rs"]
mod correction;
#[path = "../.local/system/ops.rs"]
mod ops;
#[path = "../.local/system/provider.rs"]
mod provider;
#[path = "../src/team.rs"]
mod team;
use provider::{Activation, Kappa, NumericalHost, Operation, Provider, Task, Work};
use std::cell::Cell;
use std::rc::Rc;

struct Host {
    changed: Rc<Cell<bool>>,
    receipts: Vec<(Work, bool)>,
}
impl NumericalHost for Host {
    fn capabilities(&self) -> Activation {
        Activation {
            model: [1; 32],
            weights: [2; 32],
            surface: [3; 32],
            available: 2,
            workers: if self.changed.get() { 1 } else { 2 },
        }
    }
    fn kappa(_: &[u8]) -> Kappa {
        [5; 32]
    }
    fn settle_operation(&mut self, id: Kappa, w: Work, ok: bool) {
        assert_eq!(id, [5; 32]);
        self.receipts.push((w, ok));
    }
}
fn open(changed: Rc<Cell<bool>>) -> Provider<Host> {
    Provider::activate(
        Host {
            changed,
            receipts: vec![],
        },
        [5; 32],
    )
    .unwrap()
}
fn ops_for<'a>(a: &'a mut [f32], b: &'a mut [f32]) -> [Operation<'a>; 2] {
    [
        Operation::ApplyDelta {
            state: a,
            key: &[1.],
            decay: &[1.],
            corrections: &[2.],
        },
        Operation::ApplyDelta {
            state: b,
            key: &[1., 2.],
            decay: &[1.],
            corrections: &[2., 3.],
        },
    ]
}
#[test]
fn settle_after_join_in_model_order() {
    let mut engine = open(Default::default());
    let (mut a, mut b) = ([1.], [0.; 4]);
    engine
        .compute_frame(ops_for(&mut a, &mut b), |tasks| {
            std::thread::scope(|scope| {
                for task in tasks.iter_mut().rev() {
                    scope.spawn(move || task.execute());
                }
            });
        })
        .unwrap();
    assert_eq!(a, [3.]);
    assert_eq!(b, [2., 4., 3., 6.]);
    let log = engine.into_host().receipts;
    assert_eq!(log.len(), 2);
    for (i, (work, ok)) in log.into_iter().enumerate() {
        assert!(ok);
        assert_eq!(
            work,
            Work::Delta {
                width: i + 1,
                gates: 1,
                project: false
            }
        );
    }
}
#[test]
fn failed_dispatch_never_confirms_a_partial_frame() {
    for fault in [
        "missing",
        "duplicate",
        "changed",
        "bad shape",
        "reordered",
        "before",
    ] {
        let changed = Rc::new(Cell::new(false));
        let mut engine = open(changed.clone());
        let (mut a, mut b) = ([1.], [0.; 4]);
        if fault == "before" {
            changed.set(true);
        }
        let len = if fault == "bad shape" { 3 } else { 4 };
        let result = engine.compute_frame(ops_for(&mut a, &mut b[..len]), |tasks| {
            assert_ne!(fault, "before");
            tasks[1].execute();
            if fault != "missing" {
                tasks[0].execute();
            }
            if fault == "duplicate" {
                tasks[0].execute();
            }
            if fault == "changed" {
                changed.set(true);
            }
            if fault == "reordered" {
                tasks.swap(0, 1);
            }
        });
        assert!(result.is_none(), "{fault}");
        changed.set(false);
        // Rejection returns the provider to Ready.
        engine
            .compute_frame(ops_for(&mut a, &mut b), |tasks| {
                team::each_mut(tasks, Task::execute)
            })
            .unwrap();
        let log = engine.into_host().receipts;
        assert_eq!(
            log.iter().map(|x| x.1).collect::<Vec<_>>(),
            [false, false, true, true]
        );
    }
}
#[test]
fn empty_frames_do_not_dispatch_or_settle() {
    let mut engine = open(Default::default());
    assert!(engine.compute_frame([], |_| panic!()).is_none());
    assert!(engine.into_host().receipts.is_empty());
}
