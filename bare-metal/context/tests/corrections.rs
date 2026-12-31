// Compare the linked recording operation and its restoration against the
// pinned, unmodified SDK. Compare bits even for subnormals and signed zero.
#![allow(dead_code)]
#[path = "../.local/system/ops.rs"]
mod ops;
#[path = "../.local/products/ops.rs"]
mod original;

fn same(left: &[f32], right: &[f32]) {
    assert_eq!(left.len(), right.len());
    for (i, (a, b)) in left.iter().zip(right).enumerate() {
        assert_eq!(a.to_bits(), b.to_bits(), "lane {i}");
    }
}

fn exercise(width: usize, gates: usize) {
    let mut seed = 1u32;
    let mut input = |n: usize| -> Vec<f32> {
        (0..n)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                match seed & 31 {
                    0 => -0.0,
                    1 => f32::from_bits(1),
                    2 => -f32::MIN_POSITIVE,
                    _ => (seed as i32) as f32 / (i32::MAX as f32 * 7.),
                }
            })
            .collect()
    };
    let mut expected = input(width * width);
    let mut live = expected.clone();
    let mut recovered = expected.clone();
    for t in 0..11 {
        let key = input(width);
        let value = input(width);
        let query = input(width);
        let logs: Vec<_> = input(gates).into_iter().map(|x| -x.abs()).collect();
        let gain = if t == 0 { 0. } else { 0.675 };
        let mut ref_y = vec![0.; width];
        let mut y = ref_y.clone();
        let mut decay = vec![f32::NAN; gates];
        let mut residual = vec![f32::NAN; width];
        let project = t % 2 == 0;
        original::delta(
            original::Delta {
                key: &key,
                value: &value,
                log_decay: &logs,
                gain,
            },
            &mut expected,
            &mut vec![0.; gates],
            project.then_some((&query, &mut ref_y)),
        )
        .unwrap();
        ops::capture_delta(
            ops::Delta {
                key: &key,
                value: &value,
                log_decay: &logs,
                gain,
            },
            &mut live,
            &mut decay,
            project.then_some((&query, &mut y)),
            Some(&mut residual),
        )
        .unwrap();
        same(&ref_y, &y);
        same(&expected, &live);
        ops::apply(&mut recovered, &key, &decay, &residual).unwrap();
        same(&expected, &recovered);
    }
}

#[test]
fn exact_scalar_decay() {
    for w in [1, 3, 17, 128] {
        exercise(w, 1);
    }
}

#[test]
fn exact_lane_decay() {
    for w in [2, 7, 128] {
        exercise(w, w);
    }
}

#[test]
fn separate_rounding() {
    // Exact product differs from its rounded value, so fusion would
    // produce a nonzero result after cancellation.
    let a = 1.0f32 + f32::EPSILON;
    let b = 1.0f32 - f32::EPSILON;
    let mut row = [-1.0f32];
    ops::apply(&mut row, &[a], &[1.0], &[b]).unwrap();
    same(&row, &[0.0]);
    assert_ne!(a.mul_add(b, -1.0), row[0]);
    let mut zero = [-0.0];
    ops::apply(&mut zero, &[-0.0], &[0.0], &[1.]).unwrap();
    same(&zero, &[-0.0]);
}

#[test]
fn reject_invalid_records() {
    use ops::apply;
    let mut row = [1.];
    assert_eq!(apply(&mut row, &[], &[1.], &[]), None);
    assert_eq!(apply(&mut row, &[1.], &[1.], &[]), None);
    assert_eq!(apply(&mut row, &[1.], &[1., 1.], &[1.]), None);
    assert_eq!(apply(&mut row, &[1.], &[-1.], &[1.]), None);
    assert_eq!(apply(&mut row, &[f32::NAN], &[1.], &[1.]), None);
    assert_eq!(apply(&mut row, &[1.], &[1.], &[f32::INFINITY]), None);
    let d = ops::Delta {
        key: &[1.],
        value: &[1.],
        log_decay: &[0.],
        gain: 1.,
    };
    assert_eq!(
        ops::capture_delta(d, &mut row, &mut [0.], None, Some(&mut [])),
        None
    );
    same(&row, &[1.]);
    assert_eq!(apply(&mut row, &[f32::MAX], &[1.], &[2.]), None);
}

#[test]
fn identity_matches_unmodified_transition_and_recording() {
    let vals = [
        -0.0f32,
        0.0,
        f32::from_bits(1),
        -f32::MIN_POSITIVE,
        -0.125,
        0.75,
        1.0 - f32::EPSILON,
    ];
    for width in [1, 3, 7, 128] {
        let key: Vec<_> = vals.iter().copied().cycle().take(width).collect();
        let value: Vec<_> = vals.iter().rev().copied().cycle().take(width).collect();
        for gates in [1, width] {
            let logs: Vec<_> = vals.iter().cycle().take(gates).map(|x| -x.abs()).collect();
            for gain in [-0.0f32, 0.0, 0.6875] {
                for project in [false, true] {
                    let mut expected = vec![0.; width * width];
                    let mut original_y = vec![0.; width];
                    let mut factors = vec![0.; gates];
                    original::delta(
                        original::Delta {
                            key: &key,
                            value: &value,
                            log_decay: &logs,
                            gain,
                        },
                        &mut expected,
                        &mut factors,
                        project.then_some((&value, &mut original_y)),
                    )
                    .unwrap();
                    for record in [false, true] {
                        let mut state = vec![f32::NAN; width * width];
                        let mut decay = vec![f32::NAN; gates];
                        let mut y = vec![0.; width];
                        let mut corrections = vec![f32::NAN; width];
                        ops::initial_delta(
                            ops::Delta {
                                key: &key,
                                value: &value,
                                log_decay: &logs,
                                gain,
                            },
                            &mut state,
                            &mut decay,
                            project.then_some((&value, &mut y)),
                            record.then_some(&mut corrections),
                        )
                        .unwrap();
                        same(&expected, &state);
                        same(&original_y, &y);
                        same(&factors, &decay);
                        if record {
                            let mut replayed = vec![0.; width * width];
                            ops::apply(&mut replayed, &key, &decay, &corrections).unwrap();
                            same(&expected, &replayed);
                        }
                    }
                }
            }
        }
    }
}
#[test]
fn identity_still_rejects_nonfinite_key_and_bad_shapes() {
    for key in [&[f32::INFINITY][..], &[f32::NAN][..], &[1., 2.][..]] {
        let d = ops::Delta {
            key,
            value: &[0.],
            log_decay: &[0.],
            gain: 1.,
        };
        assert!(ops::initial_delta(d, &mut [0.], &mut [0.], None, None).is_none());
    }
}

#[test]
fn indexed_rows_match_unmodified_sdk() {
    let mut seed = 0x1234_u32;
    let mut values = |n| {
        (0..n)
            .map(|i| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                match i % 13 {
                    0 => -0.0,
                    1 => f32::from_bits(1),
                    2 => -f32::MIN_POSITIVE,
                    _ => (seed as i32 as f32) / (i32::MAX as f32),
                }
            })
            .collect::<Vec<_>>()
    };
    for n in [1, 2, 3, 7, 31, 128, 2048] {
        let x = values(n);
        let mut actual = vec![0.; n];
        let mut expected = vec![0.; n];
        for eps in [f32::MIN_POSITIVE, 1e-6, 1.] {
            original::rms(
                n,
                eps,
                |i| Some(x[i]),
                |i, v| {
                    expected[i] = v;
                    Some(())
                },
            )
            .unwrap();
            ops::normalize(&x, eps, &mut actual).unwrap();
            same(&expected, &actual);
        }
        for streams in [1, 3, 4, 11] {
            let inputs = values(n * streams);
            let weights = values(n * streams);
            for gated in [false, true] {
                for (i, lane) in expected.iter_mut().enumerate() {
                    *lane = original::hyper(streams, gated, -0.7, |h| {
                        Some((
                            inputs[h * n + i],
                            weights[if gated { h * n + i } else { h }],
                        ))
                    })
                    .unwrap();
                }
                if gated {
                    ops::gated(&inputs, &weights, -0.7, &mut actual).unwrap();
                } else {
                    ops::shared(&inputs, &weights[..streams], -0.7, &mut actual).unwrap();
                }
                same(&expected, &actual);
            }
            let mut hidden = inputs.clone();
            ops::inject(&mut hidden, &x, &weights[..streams]).unwrap();
            for (i, &v) in hidden.iter().enumerate() {
                let expected =
                    inputs[i] + (2. * original::sigmoid(weights[i / n]).unwrap()) * x[i % n];
                assert_eq!(v.to_bits(), expected.to_bits());
            }
        }
    }
}

#[test]
fn indexed_geometry_refuses_before_writing() {
    let mut row = [2., 3.];
    assert_eq!(ops::normalize(&[1.], 1., &mut row), None);
    assert_eq!(ops::normalize(&[1., 2.], -1., &mut row), None);
    assert_eq!(ops::normalize(&[], 0., &mut []), None);
    assert_eq!(ops::shared(&[], &[], 1., &mut row), None);
    assert_eq!(ops::gated(&[1., 2., 3.], &[1.; 3], 1., &mut row), None);
    assert_eq!(ops::inject(&mut row, &[1.; 3], &[1.]), None);
    same(&row, &[2., 3.]);
}

#[test]
fn retained_cut_after_large_cancellation() {
    // The two outer products overflow binary32 individually. Exact
    // contraction keeps the intervening unit and yields a zero residual.
    let key = [2., 1., -2.];
    let prior = [f32::MAX, 1., f32::MAX].repeat(key.len());
    let mut live = prior.clone();
    let mut restored = prior.clone();
    let mut residual = [f32::NAN; 3];
    let mut decay = [f32::NAN];
    let mut output = [f32::NAN; 3];
    ops::capture_delta(
        ops::Delta {
            key: &key,
            value: &[1.; 3],
            log_decay: &[0.],
            gain: 1.,
        },
        &mut live,
        &mut decay,
        Some((&key, &mut output)),
        Some(&mut residual),
    )
    .unwrap();
    same(&residual, &[0.; 3]);
    same(&decay, &[1.]);
    same(&live, &prior);
    same(&output, &[1. / 3f32.sqrt(); 3]);
    ops::apply(&mut restored, &key, &decay, &residual).unwrap();
    same(&live, &restored);
}
