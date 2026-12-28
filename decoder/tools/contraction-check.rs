#![no_std]
#[cfg(test)]
extern crate std;
pub mod rows {
    include!("rows.rs");
    #[cfg(test)]
    pub fn decoded(bytes: &[u8], kind: Encoding, i: usize) -> f32 {
        let b = Block::prepare(kind, bytes).unwrap();
        let scaled = b.scale * f32::from(b.coefficients[i]);
        match b.minimum {
            Some(m) => scaled - m * f32::from(b.minima[i / HALF_GROUP]),
            None => scaled,
        }
    }
    #[cfg(test)]
    pub fn grid_coefficients(bytes: &[u8], kind: Grid) -> [f32; LANES] {
        let b = Expert::prepare(kind, bytes).unwrap();
        let scale = kind.normalize(b.scale).unwrap();
        b.coefficients.map(|q| scale * f32::from(q))
    }
}

#[cfg(test)]
mod tests {
    use super::rows::{direct::*, *};
    use std::{vec, vec::Vec};
    #[test]
    fn packed_alphabets() {
        // Exercise every byte at every offset, both constant and varying planes.
        for stride in [0, 1, u8::MAX] {
            for seed in u8::MIN..=u8::MAX {
                let byte = |i: usize| seed.wrapping_add((i as u8).wrapping_mul(stride));
                let codes: [i8; LANES] = core::array::from_fn(|i| byte(i) as i8);
                let sums: [i16; PARTS] = core::array::from_fn(|p| {
                    codes.as_chunks::<{ LANES / PARTS }>().0[p]
                        .iter()
                        .copied()
                        .map(i16::from)
                        .sum()
                });
                let scale = -0.125f32;
                let mut x = scale.to_le_bytes().to_vec();
                x.extend(codes.map(|n| n as u8));
                x.extend(sums.into_iter().flat_map(i16::to_le_bytes));
                let unit = 0x3c00u16;
                let fill = |count: usize| {
                    let mut w: Vec<_> = (0..count).map(byte).collect();
                    w[..2].copy_from_slice(&unit.to_le_bytes());
                    w
                };
                let activations = codes.map(|c| f32::from(c) / 7.0);
                let raw: Vec<_> = activations.into_iter().flat_map(f32::to_le_bytes).collect();
                let q = fill(Q8_BYTES);
                let signed: [i8; Q8_WIDTH] = q[2..]
                    .try_into()
                    .map(|b: &[u8; Q8_WIDTH]| b.map(|v| v as i8))
                    .unwrap();
                assert_eq!(
                    symmetric(&q, &q),
                    Q8::prepare(&q).unwrap().term(unit, &signed)
                );
                let expected = signed
                    .iter()
                    .zip(activations)
                    .fold(0.0_f32, |a, (v, x)| a + f32::from(*v) * x);
                assert_eq!(ordered_symmetric(&q, &raw[..Q8_WIDTH * 4]), Some(expected));
                for kind in [
                    Encoding::AffineFour,
                    Encoding::AffineFive,
                    Encoding::SignedSix,
                ] {
                    let mut w = fill(kind.bytes());
                    let run = match kind {
                        Encoding::SignedSix => {
                            let n = w.len();
                            w[n - 2..].copy_from_slice(&unit.to_le_bytes());
                            signed_six
                        }
                        other => {
                            w[2..4].copy_from_slice(&unit.to_le_bytes());
                            if matches!(other, Encoding::AffineFour) {
                                affine_four
                            } else {
                                affine_five
                            }
                        }
                    };
                    let ordered = match kind {
                        Encoding::SignedSix => ordered_signed_six,
                        Encoding::AffineFour => ordered_affine_four,
                        Encoding::AffineFive => ordered_affine_five,
                    };
                    let expected = activations
                        .iter()
                        .enumerate()
                        .fold(0.0_f32, |v, (i, x)| v + decoded(&w, kind, i) * x);
                    assert_eq!(
                        ordered(&w, &raw).map(f32::to_bits),
                        Some(expected.to_bits())
                    );
                    let mut acc = Accumulator::default();
                    acc.apply(&Block::prepare(kind, &w).unwrap(), scale, &codes, &sums);
                    assert_eq!(
                        run(&w, &x).map(f32::to_bits),
                        acc.finish().map(f32::to_bits)
                    );
                    assert!(run(&w, &x[1..]).is_none());
                }
                for grid in [Grid::Explicit, Grid::Indexed] {
                    let w = fill(grid.bytes());
                    let run = match grid {
                        Grid::Explicit => explicit,
                        Grid::Indexed => indexed,
                    };
                    let ordered = match grid {
                        Grid::Explicit => ordered_explicit,
                        Grid::Indexed => ordered_indexed,
                    };
                    let expected = grid_coefficients(&w, grid)
                        .into_iter()
                        .zip(activations)
                        .fold(0.0_f32, |v, (c, x)| v + c * x);
                    assert_eq!(
                        ordered(&w, &raw).map(f32::to_bits),
                        Some(expected.to_bits())
                    );
                    let term = Expert::prepare(grid, &w).unwrap().term(scale, &codes);
                    assert_eq!(
                        run(&w, &x).map(f32::to_bits),
                        grid.normalize(0.0 + term).map(f32::to_bits)
                    );
                    assert!(run(&w[1..], &x).is_none());
                }
            }
        }
    }
    #[test]
    fn wide_accumulation() {
        let x = [1.0f32, 1., -1.];
        let bytes = |a: [f32; 3]| a.into_iter().flat_map(f32::to_le_bytes).collect::<Vec<_>>();
        let w = [f32::from_bits(0x4e800000), 1., f32::from_bits(0x4e800000)];
        assert_eq!(plain(&bytes(w), &bytes(x)), Some(1.));
        let bf: Vec<_> = w
            .into_iter()
            .flat_map(|v| ((v.to_bits() >> 16) as u16).to_le_bytes())
            .collect();
        assert_eq!(bfloat(&bf, &bytes(x)), Some(1.));
        assert_eq!(ordered_bfloat(&bf, &bytes(x)), Some(0.));
        assert_eq!(ordered_plain(&bytes(w), &bytes(x)), Some(0.));
        assert!(plain(&vec![], &[]).is_none());
    }
}
