// Hold one activation position active in each of two distinct consumers.
// Pulse every bit of the coefficient and multiplier coordinates in turn.
// A changed read, gain, ordinal or consumer gives a different signature.
use std::cell::Cell;
const H: usize = SUMS;
const V: usize = H * 2;
const LANES: usize = SUMS * GROUP_SIZE;
type Pair = [[i8; V]; GROUP_SIZE / V];

fn isolate<const WIRE: u32, const G: usize>() {
    let gains = SUMS * G;
    let segment = LANES / gains;
    let bits = |n: usize| n.next_power_of_two().ilog2();
    for i in 0..LANES {
        let active = [i, LANES - 1 - i];
        let mut x = [[0; LANES]; 2];
        x[0][active[0]] = 1;
        x[1][active[1]] = -1;
        for bit in 0..=bits(LANES) + bits(gains) {
            let pulse =
                |k: usize, start: u32| i8::from(bit < start || ((k >> (bit - start)) & 1 == 1));
            let coefficient = |k| if bit < bits(LANES) { pulse(k, 0) } else { 1 };
            let gain = |k| {
                if bit == bits(LANES) + bits(gains) {
                    1
                } else {
                    pulse(k, bits(LANES))
                }
            };
            let m = core::array::from_fn(|g| core::array::from_fn(|s| i16::from(gain(g * G + s))));
            let next = Cell::new(0);
            let actual = residue_product::<WIRE, 2, G>(
                |g| {
                    assert_eq!(next.replace(g + 1), g);
                    core::array::from_fn(|p| {
                        core::array::from_fn(|j| coefficient(g * GROUP_SIZE + p * V + j))
                    })
                },
                &m,
                x.each_ref(),
            );
            assert_eq!(next.get(), SUMS);
            for (c, k) in active.into_iter().enumerate() {
                let mut expected = [0; H];
                expected[k % H] = i32::from(x[c][k] * coefficient(k) * gain(k / segment));
                assert_eq!(
                    actual[c], expected,
                    "wire {WIRE} input {c} coordinate {k} bit {bit}"
                );
            }
        }
    }
}
