//! Read the immutable IQ3 representation directly. No rank block or
//! per-route dictionary is needed for the encoded alternative.
use super::super::product::packed::*;
use super::{Grid, Operand, SUMS};
use std::arch::x86_64::*;

const _: () = {
    assert!(INDEX_COUNT == size_of::<u64>());
    assert!(SIGN_BYTES == size_of::<i32>());
    assert!(COEFFICIENTS == size_of::<__m256i>());
    assert!(MASK_BITS == u8::BITS as usize / 2);
};
const BIT: [i16; INDEX_COUNT] = {
    let mut bits = [0; INDEX_COUNT];
    let mut i = 0;
    while i < INDEX_COUNT {
        bits[i] = 1 << i;
        i += 1;
    }
    bits
};
const EVEN_ODD: [i8; size_of::<__m128i>()] = {
    let mut order = [0; size_of::<__m128i>()];
    let half = order.len() / 2;
    let mut i = 0;
    while i < half {
        order[i] = (2 * i) as i8;
        order[i + half] = (2 * i + 1) as i8;
        i += 1;
    }
    order
};

// SAFETY: the caller admits AVX2 before executing a projection.
#[target_feature(enable = "avx2")]
pub(super) unsafe fn fold<const HIGH: bool>(
    raw: &[u8],
    inputs: &[&[Operand]],
    out: &mut [f32],
) -> Option<()> {
    let grid = if HIGH { Grid::Explicit } else { Grid::Indexed };
    let mut stream = raw.chunks_exact(grid.bytes());
    let basis = VECTORS_BY_SIGN.as_ptr().cast::<i32>();
    let nibble = _mm_set1_epi8(((1 << MASK_BITS) - 1) as i8);
    let parity = _mm256_broadcastsi128_si256(unsafe { _mm_loadu_si128(EVEN_ODD.as_ptr().cast()) });
    let bits = unsafe { _mm_loadu_si128(BIT.as_ptr().cast()) };
    let bank = _mm_set1_epi16(ENTRIES_PER_BANK as i16);
    for row in out.chunks_exact_mut(inputs.len()) {
        row.fill(0.);
        for k in 0..inputs[0].len() {
            let block = Encoded::<HIGH>::read(stream.next()?)?;
            let mut groups = [(_mm256_setzero_si256(), _mm256_setzero_si256()); SUMS];
            for (g, slot) in groups.iter_mut().enumerate() {
                let (codes, high, signs, factor) = block.group(g);
                let mut code = _mm_cvtepu8_epi16(_mm_cvtsi64_si128(i64::from_le_bytes(*codes)));
                if HIGH {
                    let flag = _mm_and_si128(bits, _mm_set1_epi16(i16::from(high)));
                    let selected = _mm_and_si128(_mm_cmpeq_epi16(flag, bits), bank);
                    code = _mm_add_epi16(code, _mm_add_epi16(bank, selected));
                }
                let masks = _mm_cvtsi32_si128(i32::from_le_bytes(signs));
                let split = _mm_unpacklo_epi8(masks, _mm_srli_epi16::<{ MASK_BITS as i32 }>(masks));
                let offsets = _mm_or_si128(
                    _mm_slli_epi16::<{ MASK_BITS as i32 }>(code),
                    _mm_cvtepu8_epi16(_mm_and_si128(split, nibble)),
                );
                // Each offset is (code << MASK_BITS) | sign. The maximum
                // code is the final word in the third bank. No padding read.
                let v =
                    unsafe { _mm256_i32gather_epi32::<4>(basis, _mm256_cvtepu16_epi32(offsets)) };
                // Operand stores all even lanes followed by all odd lanes.
                let w = _mm256_permute4x64_epi64::<0b11_01_10_00>(_mm256_shuffle_epi8(v, parity));
                *slot = (w, _mm256_set1_epi16(factor));
            }
            unsafe { apply(&groups, block.scale, k, inputs, row) };
        }
        for y in row {
            *y = grid.normalize(*y)?;
        }
    }
    (stream.len() == 0 && stream.remainder().is_empty()).then_some(())
}

// Both admitted encodings yield one borrowed coefficient view per block.
// Only input-dependent terms remain below this join. Complete integer
// reductions before applying either scale in the original block order.
#[inline]
#[target_feature(enable = "avx2")]
pub(super) unsafe fn apply(
    groups: &[(__m256i, __m256i); SUMS],
    scale: f32,
    k: usize,
    inputs: &[&[Operand]],
    row: &mut [f32],
) {
    for (y, x) in row.iter_mut().zip(inputs) {
        let a = &x[k];
        let mut total = _mm256_setzero_si256();
        for ((w, factor), lanes) in groups.iter().zip(&a.codes) {
            // Exactly one group. abs(-128) is an unsigned 128.
            let v = unsafe { _mm256_loadu_si256(lanes.as_ptr().cast()) };
            let pair = _mm256_maddubs_epi16(_mm256_abs_epi8(v), _mm256_sign_epi8(*w, v));
            total = _mm256_add_epi32(total, _mm256_madd_epi16(pair, *factor));
        }
        let mut sums = [0i32; size_of::<__m256i>() / size_of::<i32>()];
        unsafe {
            _mm256_storeu_si256(sums.as_mut_ptr().cast(), total);
        }
        *y += (scale * a.scale) * (sums.into_iter().sum::<i32>() as f32);
    }
}
