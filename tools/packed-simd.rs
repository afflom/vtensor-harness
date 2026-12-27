//! Lower one verified IQ3 block into signed vector coordinates for all its
//! active columns. No expanded expert competes with the encoded heap view.
use super::{packed::*, LANES, SUMS};
use core::arch::wasm32::*;

const _: () = {
    assert!(COEFFICIENTS == 2 * size_of::<v128>());
    assert!(INDEX_COUNT == 2 * SIGN_BYTES && SIGN_BYTES == size_of::<i32>());
    // Four byte products enter one i16 lane before the scaled dot.
    let mut code = 0;
    while code < super::SIGNS {
        let magnitude = super::TABLES[code] as i32;
        assert!(4 * magnitude * -(i8::MIN as i32) <= i16::MAX as i32);
        assert!(
            magnitude * -(i8::MIN as i32) * LANES as i32 * (1 + 2 * super::LOW as i32) <= i32::MAX
        );
        code += 1;
    }
};

pub struct Compact {
    scale: f32,
    groups: [(v128, v128, v128); SUMS],
}

impl Compact {
    #[inline(always)]
    pub fn read<const HIGH: bool>(raw: &[u8]) -> Option<Self> {
        let block = Encoded::<HIGH>::read(raw)?;
        let groups = core::array::from_fn(|g| {
            let (codes, high, signs, factor) = block.group(g);
            let at = |i: usize| {
                let bank = if HIGH {
                    1 + ((high >> i) & 1) as usize
                } else {
                    0
                };
                let bits = (signs[i / 2] >> ((i % 2) * MASK_BITS)) & super::LOW;
                VECTORS_BY_SIGN[bank * ENTRIES_PER_BANK + codes[i] as usize][bits as usize]
            };
            (
                i32x4(at(0), at(1), at(2), at(3)),
                i32x4(at(4), at(5), at(6), at(7)),
                i16x8_splat(factor),
            )
        });
        Some(Self {
            scale: block.scale,
            groups,
        })
    }

    #[inline(always)]
    pub fn term(&self, scale: f32, input: &[i8; LANES]) -> f32 {
        let mut total = i32x4_splat(0);
        for (&(a, b, factor), x) in self.groups.iter().zip(input.as_chunks::<COEFFICIENTS>().0) {
            let (l, h) = x.split_at(size_of::<v128>());
            let load = |s: &[i8]| {
                i8x16(
                    s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11],
                    s[12], s[13], s[14], s[15],
                )
            };
            let pair =
                |w, v| i16x8_add(i16x8_extmul_low_i8x16(w, v), i16x8_extmul_high_i8x16(w, v));
            let words = i16x8_add(pair(a, load(l)), pair(b, load(h)));
            total = i32x4_add(total, i32x4_dot_i16x8(words, factor));
        }
        let value = i32x4_extract_lane::<0>(total)
            + i32x4_extract_lane::<1>(total)
            + i32x4_extract_lane::<2>(total)
            + i32x4_extract_lane::<3>(total);
        (self.scale * scale) * value as f32
    }
}
