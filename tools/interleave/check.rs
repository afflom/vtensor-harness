// Run the two complete row programs against the same bytes in one WASM.
// Exercise every signed activation byte at every coordinate, including
// negative extrema, with several successive blocks in one ordered fold.
#![allow(dead_code)]
mod coordinates;
mod original;
mod rows;
use original::{LANES, PARTS};

fn compare(w: &[u8], x: &[i8; LANES], scales: &[i16; PARTS], n: usize) {
    macro_rules! check {
        ($encoding:ident) => {{
            let mut a = original::Accumulator::default();
            let mut b = rows::Accumulator::default();
            let kind = original::Encoding::$encoding;
            let other = rows::Encoding::$encoding;
            assert_eq!(kind.bytes(), other.bytes());
            for bytes in w.chunks_exact(kind.bytes()).take(n) {
                let left = original::Block::prepare(kind, bytes);
                let right = rows::Block::prepare(other, bytes);
                match (left, right) {
                    (Some(l), Some(r)) => {
                        a.apply(&l, 0.125, x, scales);
                        b.apply(&r, 0.125, x, scales);
                        assert_eq!(a.finish().map(f32::to_bits), b.finish().map(f32::to_bits));
                    }
                    (None, None) => (),
                    _ => panic!(),
                }
            }
        }};
    }
    check!(AffineFour);
    check!(AffineFive);
    check!(SignedSix);
}

#[no_mangle]
pub fn verify() -> usize {
    let mut state = 0u32;
    let mut next = || {
        state = state.wrapping_mul(1664525).wrapping_add(1013904223);
        (state >> 24) as u8
    };
    let mut cases = 0;
    for i in u8::MIN..=u8::MAX {
        let mut raw: [u8; LANES * 4] = core::array::from_fn(|_| next());
        let x = core::array::from_fn(|j| i.wrapping_add(j as u8) as i8);
        let sums = core::array::from_fn(|j| {
            x.chunks_exact(LANES / PARTS)
                .nth(j)
                .unwrap()
                .iter()
                .map(|&b| i16::from(b))
                .sum()
        });
        compare(&raw, &x, &sums, 4);
        raw.fill(i);
        compare(&raw, &x, &sums, 4);
        for j in 0..LANES {
            let mut one = [0; LANES];
            one[j] = i as i8;
            raw[j] = next();
            let mut one_sums = [0; PARTS];
            one_sums[j / (LANES / PARTS)] = i16::from(one[j]);
            compare(&raw, &one, &one_sums, 1);
            cases += 1;
        }
        cases += 2;
    }
    cases
}
