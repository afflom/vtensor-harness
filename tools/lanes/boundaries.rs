// Run the same counterexamples against both generated modules on each target.
#![allow(dead_code, unused_parens)]
#[path = "source/ops.rs"]
mod candidate;
#[path = "control/ops.rs"]
mod control;

#[no_mangle]
pub extern "C" fn boundaries() {
    use std::hint::black_box;
    macro_rules! verify {
        ($host:ident) => {{
            use $host::{contract, delta, radix::Factor, Delta};
            let mut state = black_box([-1.0]);
            let mut out = [-1.0];
            let mut scratch = [0.0];
            let mut factors = [Factor::default(); 2];
            for (key, value) in [(&[][..], &[][..]), (&[1.0][..], &[][..])] {
                let d = Delta {
                    key,
                    value,
                    log_decay: &[0.],
                    gain: 1.,
                };
                assert!(delta(d, &mut state, &mut scratch, &mut factors, None).is_none());
                assert_eq!(state, [-1.0]);
            }
            assert_eq!(contract(&[], &[]), None);
            assert_eq!(contract(&[1.], &[]), None);
            // Adjacent factors straddle one. A fused multiply-add would
            // produce a nonzero residual instead of the required zero.
            let e = black_box(f32::EPSILON);
            let d = Delta {
                key: &[1. + e],
                value: &[-e],
                log_decay: &[0.],
                gain: 1. - e,
            };
            assert!(delta(
                d,
                &mut state,
                &mut scratch,
                &mut factors,
                Some((&[1.], &mut out))
            )
            .is_some());
            assert_eq!(state[0].to_bits(), 0);
            assert_eq!(out[0].to_bits(), 0);
            // The first contraction, correction, and final contraction can
            // independently overflow even with entirely finite input.
            for (key, value, gain, query) in
                [(2., 0., 1., 1.), (0., f32::MAX, 2., 1.), (0., 0., 1., 2.)]
            {
                state[0] = black_box(f32::MAX);
                out[0] = -1.;
                let d = Delta {
                    key: &[key],
                    value: &[value],
                    log_decay: &[0.],
                    gain,
                };
                assert!(delta(
                    d,
                    &mut state,
                    &mut scratch,
                    &mut factors,
                    Some((&[query], &mut out))
                )
                .is_none());
                assert_eq!(out[0], -1.);
                if value == 0. {
                    assert_eq!(state[0], f32::MAX);
                } else {
                    assert!(state[0].is_nan());
                }
            }
            // Use the actual private carry span exposed by the test fixture,
            // never allocate a square matrix just to exercise a long fold.
            let span = $host::radix::test_span();
            let x = vec![1f32; span + 1];
            let mut y = vec![1f32; span + 1];
            assert_eq!(contract(&x, &y), Some((span + 1) as f32));
            y[span] = f32::NAN;
            assert_eq!(contract(&x, &y), None);
        }};
    }
    verify!(control);
    verify!(candidate);
}
fn main() {
    boundaries();
}
