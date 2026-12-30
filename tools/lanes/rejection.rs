#![allow(dead_code, unused_parens)]
#[path = "source/ops.rs"]
mod candidate;
#[path = "control/ops.rs"]
mod control;
fn main() {
    let mut cases = 0;
    for size in std::env::args().skip(1) {
        let n = size.parse::<usize>().unwrap();
        assert!(n > 0);
        for gates in [1, n] {
            for project in [true, false] {
                for offset in [0, n / 2, n - 1] {
                    for row in [0, n / 2, n - 1] {
                        for fault in [
                            f32::NEG_INFINITY,
                            f32::INFINITY,
                            f32::NAN,
                            f32::from_bits(0x7f800001),
                            f32::MAX,
                        ]
                        .map(Some)
                        .into_iter()
                        .chain([None])
                        {
                            let mut x = vec![1.0; n * n];
                            if let Some(x0) = fault {
                                x[row * n + offset] = x0;
                            }
                            let g = vec![2f32.ln(); gates];
                            let mut key = vec![0.0; n];
                            key[offset] = 1.;
                            let mut value = vec![1.; n];
                            if fault.is_none() {
                                value[row] = f32::MAX;
                                key[offset] = 4.;
                            }
                            let q = vec![0.25; n];
                            macro_rules! run {
                                ($provider:ident) => {{
                                    use $provider::{delta, radix::Factor, Delta};
                                    let mut state = x.clone();
                                    let mut out = vec![-1.; n];
                                    let mut scratch = vec![0.; gates];
                                    let mut words =
                                        vec![Factor::default(); if project { n + n } else { n }];
                                    let status = delta(
                                        Delta {
                                            key: &key,
                                            value: &value,
                                            log_decay: &g,
                                            gain: 0.5,
                                        },
                                        &mut state,
                                        &mut scratch,
                                        &mut words,
                                        project.then_some((&q, &mut out)),
                                    );
                                    assert!(status.is_none());
                                    state
                                        .into_iter()
                                        .chain(out)
                                        .map(f32::to_bits)
                                        .collect::<Vec<_>>()
                                }};
                            }
                            assert_eq!(run!(control), run!(candidate));
                            cases += 1;
                        }
                    }
                }
            }
        }
    }
    assert!(cases > 0);
    println!("{{\"rejectedRows\":{cases}}}");
}
