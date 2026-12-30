// Host realization of the board's packed integer contracts.
// Accumulation is exact inside each SDK residue. Scale in original order.
use core::arch::x86_64::*;
use prism_products::dispatch::{Q4_K, Q5_K, Q6_K};
use prism_products::{layout::*, Encoding, Grid, LANES, PARTS, Q8_BYTES, Q8_WIDTH, SUMS};
type Lane = __m128i;
const CORRECTION_PRODUCTS: usize = SUMS;
type Dual = [i16; SUMS];
type Minima = [u8; SUMS];
fn unpack(sums: &Dual) -> Dual {
    *sums
}
fn dual(sums: Dual) -> Dual {
    sums
}
fn pack_minima(m: Minima) -> Minima {
    m
}
#[inline(always)]
fn negate(values: &[u8], masks: &[u8]) -> Lane {
    unsafe {
        let mask = bytes(masks);
        _mm_sub_epi8(_mm_xor_si128(bytes(values), mask), mask)
    }
}
#[inline(always)]
fn correction(minima: &[u8; SUMS], sums: &[i16; SUMS]) -> i32 {
    unsafe {
        let m = _mm_cvtepu8_epi16(_mm_loadl_epi64(minima.as_ptr().cast()));
        let v = _mm_madd_epi16(m, _mm_loadu_si128(sums.as_ptr().cast()));
        let two = _mm_hadd_epi32(v, v);
        _mm_cvtsi128_si32(_mm_hadd_epi32(two, two))
    }
}
pub type Packet = (f32, [i8; Q8_WIDTH]);
const V: usize = size_of::<__m128i>();
const H: usize = SUMS;
const _: () = {
    assert!(cfg!(target_feature = "avx2"));
    assert!(GROUP_SIZE == V * 2 && H * 2 == V && Q8_WIDTH == GROUP_SIZE);
    assert!(LANES == GROUP_SIZE * SUMS && PARTS * V == LANES);
    assert!(GROUP_SIZE / H * (1 << (FACTOR_BITS - 1)) * 128 <= i16::MAX as usize);
    assert!(
        LANES as i64 * i8::MIN as i64 * i8::MIN as i64 * (2 * MASK as i64 + 1) <= i32::MAX as i64
    );
};
#[inline(always)]
unsafe fn bytes(x: &[u8]) -> __m128i {
    assert!(x.len() >= V);
    unsafe { _mm_loadu_si128(x.as_ptr().cast()) }
}
#[inline(always)]
fn load(x: &[i8]) -> __m128i {
    assert!(x.len() >= V);
    unsafe { _mm_loadu_si128(x.as_ptr().cast()) }
}
#[inline(always)]
unsafe fn dot(a: __m128i, b: __m128i) -> __m256i {
    _mm256_madd_epi16(_mm256_cvtepi8_epi16(a), _mm256_cvtepi8_epi16(b))
}
#[inline(always)]
unsafe fn sum(x: __m256i) -> i32 {
    let mut lanes = [0i32; SUMS];
    _mm256_storeu_si256(lanes.as_mut_ptr().cast(), x);
    lanes.into_iter().sum()
}
#[inline(always)]
unsafe fn nibble(w: __m128i, upper: bool) -> __m128i {
    _mm_and_si128(
        if upper {
            _mm_srli_epi16::<{ NIB as i32 }>(w)
        } else {
            w
        },
        _mm_set1_epi8(MASK as i8),
    )
}
#[inline(always)]
unsafe fn paired(w: __m128i, x: &[i8]) -> __m128i {
    let v = _mm256_mullo_epi16(_mm256_cvtepi8_epi16(w), _mm256_cvtepi8_epi16(load(x)));
    _mm_add_epi16(_mm256_castsi256_si128(v), _mm256_extracti128_si256::<1>(v))
}
#[inline(always)]
unsafe fn add(acc: &mut __m256i, w: __m128i, factor: i16) {
    *acc = _mm256_add_epi32(
        *acc,
        _mm256_mullo_epi32(_mm256_cvtepi16_epi32(w), _mm256_set1_epi32(factor.into())),
    );
}
type Pair = [__m128i; 2];
#[inline(always)]
fn pair(w: &[u8]) -> Pair {
    unsafe { [bytes(w), bytes(&w[V..])] }
}
#[inline(always)]
fn product(w: Pair, x: &[i8; GROUP_SIZE]) -> i32 {
    unsafe {
        sum(_mm256_add_epi32(
            dot(w[0], load(x)),
            dot(w[1], load(&x[V..])),
        ))
    }
}
#[inline(always)]
fn grid_product(groups: impl Iterator<Item = (Pair, i32)>, x: &[i8; LANES]) -> i32 {
    unsafe {
        let mut acc = _mm256_setzero_si256();
        for ((pair, factor), a) in groups.zip(x.as_chunks::<GROUP_SIZE>().0) {
            let partial = _mm256_add_epi32(dot(pair[0], load(a)), dot(pair[1], load(&a[V..])));
            acc = _mm256_add_epi32(acc, _mm256_mullo_epi32(partial, _mm256_set1_epi32(factor)));
        }
        sum(acc)
    }
}
#[inline(always)]
fn affine_bits<const KIND: u32>(low: &[u8], plane: &[u8], i: usize, g: usize) -> __m128i {
    unsafe {
        let mut w = nibble(bytes(low), g % 2 != 0);
        if KIND == Q5_K {
            let set = _mm_set1_epi8((1u8 << g) as i8);
            let bit = _mm_cmpeq_epi8(_mm_and_si128(bytes(&plane[i..]), set), set);
            w = _mm_or_si128(w, _mm_and_si128(bit, _mm_set1_epi8(1 << NIB)));
        }
        w
    }
}
#[inline(always)]
fn six_bits(low: &[u8], high: &[u8], plane: usize) -> __m128i {
    const BITS: usize = FACTOR_BITS - NIB;
    unsafe {
        let l = nibble(bytes(low), plane / 2 != 0);
        let h = _mm_srl_epi16(bytes(high), _mm_cvtsi32_si128((plane * BITS) as i32));
        let upper =
            _mm_slli_epi16::<{ NIB as i32 }>(_mm_and_si128(h, _mm_set1_epi8((1 << BITS) - 1)));
        _mm_sub_epi8(
            _mm_or_si128(l, upper),
            _mm_set1_epi8(1 << (FACTOR_BITS - 1)),
        )
    }
}
#[inline(always)]
fn residues<const KIND: u32>(
    weights: &[Pair; SUMS],
    factors: &[[i16; 2]; SUMS],
    x: &[i8; LANES],
) -> [i32; SUMS] {
    unsafe {
        let mut acc = _mm256_setzero_si256();
        for g in 0..SUMS {
            let a = paired(weights[g][0], &x[g * GROUP_SIZE..]);
            let b = paired(weights[g][1], &x[g * GROUP_SIZE + V..]);
            if KIND == Q6_K {
                add(&mut acc, a, factors[g][0]);
                add(&mut acc, b, factors[g][1]);
            } else {
                add(&mut acc, _mm_add_epi16(a, b), factors[g][0]);
            }
        }
        let mut partial = [0i32; SUMS];
        _mm256_storeu_si256(partial.as_mut_ptr().cast(), acc);
        partial
    }
}
include!("coefficients.rs");
