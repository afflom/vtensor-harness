#![allow(dead_code, unused_parens)]
#[path = "source/ops.rs"]
mod candidate;
#[path = "control/ops.rs"]
mod control;
use std::{hint::black_box, time::Instant};

fn main() {
    let sizes: Vec<usize> = std::env::args()
        .skip(1)
        .map(|s| s.parse().unwrap())
        .collect();
    assert!(!sizes.is_empty());
    for n in sizes {
        let sample = |m| {
            (0..m)
                .map(|i| (i as f32).sin() / (n as f32))
                .collect::<Vec<_>>()
        };
        let key = sample(n);
        let query = sample(n);
        let values = sample(n);
        for gates in [1, n] {
            let decay = sample(gates);
            for project in [true, false] {
                for fault in [None, Some(f32::NAN), Some(f32::INFINITY)] {
                    let mut seed = sample(n * n);
                    if let Some(x) = fault {
                        seed[n / 2] = x;
                    }
                    macro_rules! run {
                        ($variant:ident,$repeat:expr) => {{
                            use $variant::{delta, radix::Factor, Delta};
                            let mut state = seed.clone();
                            let mut out = vec![0.; n];
                            let mut words = vec![Factor::default(); n + n];
                            let mut scratch = vec![0.; gates];
                            let mut status = None;
                            let start = Instant::now();
                            for _ in 0..$repeat {
                                status = black_box(delta(
                                    Delta {
                                        key: &key,
                                        value: &values,
                                        log_decay: &decay,
                                        gain: 0.5,
                                    },
                                    &mut state,
                                    &mut scratch,
                                    &mut words,
                                    project.then_some((&query, &mut out)),
                                ));
                            }
                            let elapsed = start.elapsed().as_nanos();
                            (
                                (
                                    status,
                                    state
                                        .into_iter()
                                        .chain(out)
                                        .map(f32::to_bits)
                                        .collect::<Vec<_>>(),
                                ),
                                elapsed,
                            )
                        }};
                    }
                    let repeat = if fault.is_some() { 1 } else { 128 };
                    for reversed in [false, true, true, false] {
                        let ((before, a), (after, b)) = if reversed {
                            let trial = run!(candidate, repeat);
                            (run!(control, repeat), trial)
                        } else {
                            (run!(control, repeat), run!(candidate, repeat))
                        };
                        assert_eq!(before, after);
                        assert_eq!(before.0.is_none(), fault.is_some());
                        if fault.is_none() {
                            println!("{n},{gates},{project},{repeat},{reversed},{a},{b}");
                        }
                    }
                }
            }
        }
    }
}
