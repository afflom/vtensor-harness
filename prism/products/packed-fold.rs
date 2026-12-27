//! A portable ordered fold over the same signed dictionary as the AVX2
//! gather. A block's coefficients live through all its activation consumers.
use super::{packed::*, symbols::Operand, Grid, SUMS};

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline(always)]
fn dot(words: &[i32; INDEX_COUNT], codes: &[i8; COEFFICIENTS]) -> i32 {
    use core::arch::wasm32::*;
    let [a, b, c, d, e, f, g, h] = *words;
    let first = i32x4(a, b, c, d);
    let second = i32x4(e, f, g, h);
    // Operand stores the even lanes of the input, then its odd lanes.
    let even =
        i8x16_shuffle::<0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30>(first, second);
    let odd =
        i8x16_shuffle::<1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31>(first, second);
    let load = |[a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p]: [i8; LANES]| {
        i8x16(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p)
    };
    const LANES: usize = size_of::<v128>();
    const _: () = assert!(COEFFICIENTS == 2 * LANES);
    let (lanes, _) = codes.as_chunks::<LANES>();
    let (lo, hi) = (lanes[0], lanes[1]);
    let mul = |v, x| i16x8_add(i16x8_extmul_low_i8x16(v, x), i16x8_extmul_high_i8x16(v, x));
    let sums = i32x4_extadd_pairwise_i16x8(i16x8_add(mul(even, load(lo)), mul(odd, load(hi))));
    i32x4_extract_lane::<0>(sums)
        + i32x4_extract_lane::<1>(sums)
        + i32x4_extract_lane::<2>(sums)
        + i32x4_extract_lane::<3>(sums)
}
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
#[inline(always)]
fn dot(words: &[i32; INDEX_COUNT], codes: &[i8; COEFFICIENTS]) -> i32 {
    let mut total = 0;
    for (i, v) in words.iter().enumerate() {
        for (j, w) in v.to_le_bytes().into_iter().enumerate() {
            let lane = i * size_of::<i32>() + j;
            let slot = lane / 2 + (lane % 2) * (COEFFICIENTS / 2);
            total += i32::from(w as i8) * i32::from(codes[slot]);
        }
    }
    total
}

pub fn fold(
    grid: Grid,
    raw: &[u8],
    slots: &[&[Operand]],
    start: usize,
    out: &mut [f32],
) -> Option<()> {
    let n = slots.first()?.len();
    let width = slots.len();
    if n == 0
        || out.is_empty()
        || !out.len().is_multiple_of(width)
        || slots.iter().any(|s| s.len() != n)
    {
        return None;
    }
    let stride = n.checked_mul(grid.bytes())?;
    if !raw.len().is_multiple_of(stride) {
        return None;
    }
    let end = start.checked_add(out.len() / width)?;
    let data = raw.get(start.checked_mul(stride)?..end.checked_mul(stride)?)?;
    match grid {
        Grid::Indexed => apply::<false>(grid, data, slots, out),
        Grid::Explicit => apply::<true>(grid, data, slots, out),
    }
}

fn apply<const HIGH: bool>(
    grid: Grid,
    data: &[u8],
    slots: &[&[Operand]],
    out: &mut [f32],
) -> Option<()> {
    let mut blocks = data.chunks_exact(grid.bytes());
    for row in out.chunks_exact_mut(slots.len()) {
        row.fill(0.);
        for k in 0..slots[0].len() {
            let block = Encoded::<HIGH>::read(blocks.next()?)?;
            let groups = core::array::from_fn::<_, SUMS, _>(|g| {
                let (codes, high, signs, factor) = block.group(g);
                let words = core::array::from_fn(|i| {
                    let bank = if HIGH {
                        1 + usize::from((high >> i) & 1)
                    } else {
                        0
                    };
                    let code = bank * ENTRIES_PER_BANK + usize::from(codes[i]);
                    let sign =
                        usize::from(signs[i / 2] >> ((i % 2) * MASK_BITS)) & ((1 << MASK_BITS) - 1);
                    VECTORS_BY_SIGN[code][sign]
                });
                (words, factor)
            });
            for (y, s) in row.iter_mut().zip(slots) {
                let x = &s[k];
                let mut total = 0;
                for ((w, f), codes) in groups.iter().zip(&x.codes) {
                    total += i32::from(*f) * dot(w, codes);
                }
                *y += (block.scale * x.scale) * (total as f32);
            }
        }
        for y in row {
            *y = grid.normalize(*y)?;
        }
    }
    Some(())
}
