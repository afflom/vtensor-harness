#![no_std]
#[cfg(test)]
extern crate std;
pub mod ops;

#[cfg(test)]
mod comparison {
    use super::ops::{self, equations};
    use std::vec;
    use std::vec::Vec;

    #[test]
    fn ordered_rows_match_the_independent_loops() {
        let n: usize = env!("PRISM_WIDTH").parse().unwrap();
        let groups: usize = env!("PRISM_GROUPS").parse().unwrap();
        for width in [1, n - 1, n, n + 1] {
            let data: Vec<f32> = (0..groups * width).map(|i| (i as f32).sin()).collect();
            let mut row = data.clone();
            let eps = f32::EPSILON;
            equations::normalize(&mut row, width, eps).unwrap();
            for (x, y) in data.chunks_exact(width).zip(row.chunks_exact(width)) {
                let mut prior = vec![0.0; width];
                ops::rms(
                    width,
                    eps,
                    |j| Some(x[j]),
                    |j, v| {
                        prior[j] = v;
                        Some(())
                    },
                )
                .unwrap();
                for (a, b) in y.iter().zip(prior) {
                    assert_eq!(a.to_bits(), b.to_bits());
                }
            }
            let gate: Vec<f32> = data.iter().rev().copied().collect();
            let mut mixed = vec![0.; width];
            let scale = 1. / groups as f32;
            equations::mix(&data, &gate, scale, &mut mixed).unwrap();
            for j in 0..width {
                let prior = ops::hyper(groups, true, scale, |h| {
                    let i = h * width + j;
                    Some((data[i], gate[i]))
                })
                .unwrap();
                assert_eq!(mixed[j].to_bits(), prior.to_bits());
            }
            row.copy_from_slice(&data);
            equations::gate(&mut row).unwrap();
            for (a, b) in row.iter().zip(&data) {
                assert_eq!(a.to_bits(), ops::sigmoid(*b).unwrap().to_bits());
            }
            row.copy_from_slice(&data);
            equations::probabilities(&mut row, width).unwrap();
            for (x, y) in data.chunks_exact(width).zip(row.chunks_exact(width)) {
                let max = x.iter().copied().fold(f32::NEG_INFINITY, f32::max);
                let weights = x
                    .iter()
                    .map(|v| ops::exponential(*v - max).unwrap())
                    .collect::<Vec<_>>();
                let scale = (1.0 / weights.iter().map(|v| f64::from(*v)).sum::<f64>()) as f32;
                for (a, b) in y.iter().zip(weights) {
                    assert_eq!(a.to_bits(), (b * scale).to_bits());
                }
            }
        }
    }

    #[test]
    fn masks_require_a_valid_mass() {
        for a in [f32::INFINITY, f32::NEG_INFINITY, f32::NAN] {
            assert!(equations::probabilities(&mut [a], 1).is_none());
        }
        let mut values = [f32::NEG_INFINITY, 0., f32::MIN, f32::MAX];
        equations::probabilities(&mut values, 2).unwrap();
        assert_eq!(values, [0., 1., 0., 1.]);
        assert!(equations::probabilities(&mut values, 0).is_none());
        assert!(equations::probabilities(&mut values, 3).is_none());
    }
}
