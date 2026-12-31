// A flat reference iterates every logical scalar. The test provider has a
// different register shape and counts each physical coefficient acquisition.
use std::cell::Cell;
const SUMS: usize = 3;
const H: usize = SUMS;
const V: usize = H * 2;
const GROUP_SIZE: usize = 2 * V;
const LANES: usize = GROUP_SIZE * SUMS;
type Pair = [[i8; V]; 2];
fn trial<const K: u32, const N: usize, const G: usize>() {
    let mut w = [LIMIT; LANES];
    let mut inputs = [[i8::MIN; LANES]; N];
    let mut gains = [[-128i16; G]; SUMS];
    for step in 0..=LANES {
        if step > 0 {
            let i = step - 1;
            w[i] = -LIMIT;
            for (c, x) in inputs.iter_mut().enumerate() {
                x[i] = (i + c) as i8;
            }
            gains[i / GROUP_SIZE][i % GROUP_SIZE / (GROUP_SIZE / G)] = i as i16;
        }
        let visits = Cell::new(0);
        let out = residue_product::<K, N, G>(
            |g| {
                assert_eq!(visits.replace(g + 1), g);
                w.as_chunks::<GROUP_SIZE>().0[g]
                    .as_chunks::<V>()
                    .0
                    .try_into()
                    .unwrap()
            },
            &gains,
            inputs.each_ref(),
        );
        assert_eq!(visits.get(), SUMS);
        for c in 0..N {
            let mut expected = [0i64; SUMS];
            for i in 0..LANES {
                let m = gains.as_flattened()[i / (GROUP_SIZE / G)];
                expected[i % SUMS] += i64::from(w[i]) * i64::from(inputs[c][i]) * i64::from(m);
            }
            assert_eq!(out[c].map(i64::from), expected);
        }
    }
}
#[test]
fn exact_and_shared() {
    trial::<0, 1, AFFINE_GAINS>();
    trial::<1, 1, SIGNED_GAINS>();
    trial::<0, 2, AFFINE_GAINS>();
    trial::<1, 2, SIGNED_GAINS>();
    trial::<0, 5, AFFINE_GAINS>();
    trial::<1, 5, SIGNED_GAINS>();
}
