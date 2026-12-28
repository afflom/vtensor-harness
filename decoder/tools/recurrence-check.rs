#![no_std]
// The emitted kernel depends only on the shared arithmetic module. This
// crate can be compiled without an allocator, C runtime or WASM host.
pub mod ops;

#[cfg(test)]
mod comparison {
    use super::ops::{self, Delta};
    use std::prelude::rust_2021::*;
    use std::vec;
    use std::vec::Vec;

    fn check(n: usize, g: f32, gain: f32) {
        let input = |len: usize, phase: usize| -> Vec<f32> {
            (0..len).map(|i| ((i + phase) as f32).sin()).collect()
        };
        let key = input(n, 0);
        let values = input(n, 1);
        let query = input(n, 2);
        let predecessor = input(n * n, 3);
        let source = predecessor.clone();
        let mut dst = vec![f32::NAN; n * n];
        let mut scores = vec![f32::NAN; n];
        let mut expected = source.clone();
        let mut reference = vec![0.; n];
        ops::delta(
            Delta {
                key: &key,
                value: &values,
                log_decay: &[g],
                gain,
            },
            &mut expected,
            &mut [0.],
            Some((&query, &mut reference)),
        )
        .unwrap();
        ops::derived::project(
            &predecessor,
            &mut dst,
            &key,
            &values,
            &query,
            g,
            gain,
            &mut scores,
        )
        .unwrap();
        let bits = |x: &[f32]| x.iter().map(|v| v.to_bits()).collect::<Vec<_>>();
        assert_eq!(bits(&source), bits(&predecessor));
        assert_eq!(bits(&dst), bits(&expected));
        assert_eq!(bits(&scores), bits(&reference));
    }

    #[test]
    fn emitted_successor_and_projection_match_in_place_law() {
        for n in [1, 3, 5, 17, 33, env!("PRISM_TEST_WIDTH").parse().unwrap()] {
            for g in [-0.0, -1., -0.375, f32::MIN] {
                for gain in [0., 0.25, 1.] {
                    check(n, g, gain);
                }
            }
        }
    }

    #[test]
    fn invalid_domain_cannot_be_published() {
        assert!(ops::derived::project(&[], &mut [], &[], &[], &[], 0., 1., &mut []).is_none());
        assert!(ops::derived::project(
            &[f32::NAN],
            &mut [0.],
            &[1.],
            &[0.],
            &[0.],
            0.,
            1.,
            &mut [0.]
        )
        .is_none());
        assert!(ops::derived::project(
            &[1.],
            &mut [0.],
            &[1.],
            &[0.],
            &[0.],
            0.,
            f32::NAN,
            &mut [0.]
        )
        .is_none());
    }
}

#[cfg(test)]
extern crate std;
