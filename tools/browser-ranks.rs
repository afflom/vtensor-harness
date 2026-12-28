//! A rank block is immutable after publication. This ABI takes the actual
//! GGML Q8 row, without an activation transpose or a per-route dictionary.
use super::{
    rows::{
        self,
        symbols::{basis, Block},
    },
    Activation,
};
use core::arch::wasm32::*;

const _: () = {
    assert!(align_of::<Block>() == align_of::<u32>());
    assert!(rows::symbols::PACKED == size_of::<v128>());
};

#[no_mangle]
pub extern "C" fn prism_rank_bytes() -> usize {
    size_of::<Block>()
}

#[inline(always)]
unsafe fn term(w: &Block, a: &Activation, alphabet: v128) -> f32 {
    let mut total = i32x4_splat(0);
    for g in 0..rows::SUMS {
        let ids = v128_load(w.ranks[g].as_ptr().cast());
        let lo = i8x16_swizzle(
            alphabet,
            v128_and(ids, i8x16_splat((rows::symbols::RANKS - 1) as i8)),
        );
        let hi = i8x16_swizzle(alphabet, u8x16_shr(ids, rows::packed::MASK_BITS as u32));
        let p = a.codes.as_ptr().cast::<v128>();
        let left = v128_load(p.add(g * 2));
        let right = v128_load(p.add(g * 2 + 1));
        let even =
            i8x16_shuffle::<0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30>(left, right);
        let odd =
            i8x16_shuffle::<1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31>(left, right);
        // The alphabet's compile-time bound includes four signed products
        // and the -128 Q8 endpoint. Combine only exact integer terms.
        let pair = |x, y| i16x8_add(i16x8_extmul_low_i8x16(x, y), i16x8_extmul_high_i8x16(x, y));
        let sum = i16x8_add(pair(lo, even), pair(hi, odd));
        total = i32x4_add(
            total,
            i32x4_dot_i16x8(sum, i16x8_splat(w.factors[g] as i16)),
        );
    }
    let n = i32x4_extract_lane::<0>(total)
        + i32x4_extract_lane::<1>(total)
        + i32x4_extract_lane::<2>(total)
        + i32x4_extract_lane::<3>(total);
    (w.scale * a.scale) * n as f32
}

// SAFETY: a publisher owns one disjoint row and a verified source. A reader
// has only the sealed ranks. The provider pins all columns through the join.
#[no_mangle]
pub unsafe extern "C" fn prism_rank_row(
    n: usize,
    stride: usize,
    raw: *const u8,
    rank: *mut Block,
    inputs: *const *const Activation,
    xstride: usize,
    count: usize,
    out: *mut f32,
    pitch: usize,
) {
    let grid = if stride == rows::Grid::Explicit.bytes() {
        rows::Grid::Explicit
    } else {
        assert_eq!(stride, rows::Grid::Indexed.bytes());
        rows::Grid::Indexed
    };
    assert!(rank.is_aligned() && !rank.is_null() && n > 0 && n.is_multiple_of(rows::LANES));
    assert!(xstride == size_of::<Activation>() && count > 0 && pitch > 0);
    let alphabet = v128_load(basis(grid).as_ptr().cast());
    let columns = core::slice::from_raw_parts(inputs, count);
    const LANES: usize = size_of::<v128>() / size_of::<i8>();
    for (strip, part) in columns.chunks(LANES).enumerate() {
        let mut sums = [0f32; LANES];
        for k in 0..n / rows::LANES {
            let p = rank.add(k);
            if !raw.is_null() && strip == 0 {
                let source = core::slice::from_raw_parts(raw.add(k * stride), stride);
                p.write(Block::read(grid, source).unwrap_or_else(|| unreachable()));
            }
            for (sum, &x) in sums.iter_mut().zip(part) {
                *sum += term(&*p, &*x.add(k), alphabet);
            }
        }
        for j in 0..part.len() {
            out.add((strip * LANES + j) * pitch)
                .write(grid.normalize(sums[j]).unwrap_or_else(|| unreachable()));
        }
    }
}
