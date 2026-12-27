//! Native K-format projection. The lane permutation belongs to the encoded
//! activation, not to each weight dot. These arrays are graph-owned.
use super::*;
use core::arch::x86_64::*;

const PACK: usize = size_of::<__m128i>();
const _: () = {
    assert!(HALF_GROUP == PACK && SUMS * size_of::<i16>() == PACK);
    assert!(GROUP == PACK * 2 && PARTS == 2 * SUMS);
    assert!(LANES as i64 * i16::MIN as i64 * i8::MIN as i64 <= i32::MAX as i64);
};

pub struct Input {
    scale: f32,
    pairs: [i16; LANES],
    sums: [i16; PARTS],
}
impl Input {
    pub fn new(scale: f32, codes: &[i8; LANES], sums: [i16; PARTS]) -> Self {
        let mut pairs = [0i16; LANES];
        for (x, y) in codes
            .as_chunks::<PACK>()
            .0
            .iter()
            .zip(pairs.as_chunks_mut::<PACK>().0)
        {
            // SAFETY: the two stores cover exactly one full PACK of words.
            unsafe {
                let bytes = _mm_loadu_si128(x.as_ptr().cast());
                let paired = _mm_unpacklo_epi8(bytes, _mm_srli_si128::<{ SUMS as i32 }>(bytes));
                let signs = _mm_cmpgt_epi8(_mm_setzero_si128(), paired);
                _mm_storeu_si128(y.as_mut_ptr().cast(), _mm_unpacklo_epi8(paired, signs));
                _mm_storeu_si128(
                    y.as_mut_ptr().add(SUMS).cast(),
                    _mm_unpackhi_epi8(paired, signs),
                );
            }
        }
        Self { scale, pairs, sums }
    }
}

// Select the bit planes, widen, multiply and permute in registers. Each
// packed byte holds an independent code. Mask off cross-byte shift bits.
#[inline(always)]
fn project(
    out: &mut [i16; PACK],
    low: &[u8; PACK],
    shift: usize,
    upper: Option<(&[u8; PACK], usize, u8)>,
    bias: i16,
    scale: i16,
) {
    // SAFETY: input slices are one full vector. Output is two vectors.
    unsafe {
        let shift_bytes = |src: &[u8; PACK], n: usize, mask: u8| {
            let bits = _mm_loadu_si128(src.as_ptr().cast());
            _mm_and_si128(
                _mm_srl_epi16(bits, _mm_cvtsi32_si128(n as i32)),
                _mm_set1_epi8(mask as i8),
            )
        };
        let mut bytes = shift_bytes(low, shift, LOW);
        if let Some((src, n, mask)) = upper {
            bytes = _mm_or_si128(
                bytes,
                _mm_slli_epi16::<{ NIBBLE as i32 }>(shift_bytes(src, n, mask)),
            );
        }
        let paired = _mm_unpacklo_epi8(bytes, _mm_srli_si128::<{ SUMS as i32 }>(bytes));
        let widen = |x| {
            _mm_mullo_epi16(
                _mm_sub_epi16(x, _mm_set1_epi16(bias)),
                _mm_set1_epi16(scale),
            )
        };
        _mm_storeu_si128(
            out.as_mut_ptr().cast(),
            widen(_mm_unpacklo_epi8(paired, _mm_setzero_si128())),
        );
        _mm_storeu_si128(
            out.as_mut_ptr().add(SUMS).cast(),
            widen(_mm_unpackhi_epi8(paired, _mm_setzero_si128())),
        );
    }
}

impl Block {
    #[inline]
    pub fn prepare(kind: Encoding, bytes: &[u8]) -> Option<Self> {
        if bytes.len() != kind.bytes() {
            return None;
        }
        let mut coefficients = [0i16; LANES];
        let mut minima = [0i16; PARTS];
        let parts = coefficients.as_chunks_mut::<PACK>().0;
        const PER: usize = GROUP / PACK;
        let (scale, minimum) = match kind {
            Encoding::AffineFour | Encoding::AffineFive => {
                let (head, low) = bytes.split_at(bytes.len() - LOW_BYTES);
                let (factors, high) = head[HALF * 2..].split_at(FACTORS);
                let low = low.as_chunks::<PACK>().0;
                let high = high.as_chunks::<PACK>().0;
                for (g, group) in parts.chunks_exact_mut(PER).enumerate() {
                    let i = g % (SUMS / 2);
                    let (a, b, c) = (factors[i], factors[SUMS / 2 + i], factors[SUMS + i]);
                    let (s, m) = if g < SUMS / 2 {
                        (a & SCALE_MASK, b & SCALE_MASK)
                    } else {
                        (
                            (c & LOW) | ((a >> SCALE_BITS) << NIBBLE),
                            (c >> NIBBLE) | ((b >> SCALE_BITS) << NIBBLE),
                        )
                    };
                    for (j, dst) in group.iter_mut().enumerate() {
                        minima[g * PER + j] = i16::from(m);
                        project(
                            dst,
                            &low[(g / 2) * PER + j],
                            (g % 2) * NIBBLE,
                            high.get(j).map(|v| (v, g, 1)),
                            0,
                            i16::from(s),
                        );
                    }
                }
                (half(bytes)?, Some(half(&bytes[HALF..])?))
            }
            Encoding::SignedSix => {
                let (low, tail) = bytes.split_at(LOW_BYTES);
                let (high, tail) = tail.split_at(HIGH_BYTES * 2);
                let (scales, d) = tail.split_at(PARTS);
                let low = low.as_chunks::<PACK>().0;
                let high = high.as_chunks::<PACK>().0;
                const PLANES: usize = SUMS / 2;
                const BITS: usize = SCALE_BITS - NIBBLE;
                for (g, group) in parts.chunks_exact_mut(PER).enumerate() {
                    let (bank, plane) = (g / PLANES, g % PLANES);
                    let index = (bank * (PLANES / 2) + plane % 2) * PER;
                    for (j, dst) in group.iter_mut().enumerate() {
                        project(
                            dst,
                            &low[index + j],
                            (plane / 2) * NIBBLE,
                            Some((&high[bank * PER + j], plane * BITS, (1 << BITS) - 1)),
                            1 << (SCALE_BITS - 1),
                            i16::from(scales[g * PER + j] as i8),
                        );
                    }
                }
                (half(d)?, None)
            }
        };
        Some(Self {
            coefficients,
            minima,
            scale,
            minimum,
        })
    }
}
#[derive(Default, Clone, Copy)]
pub struct Accumulator {
    sums: [f32; SUMS],
    total: f32,
}
impl Accumulator {
    #[inline(always)]
    pub fn apply(&mut self, w: &Block, x: &Input) {
        // SAFETY: each slice has LANES words and the two folds cover SUMS
        // independent partials. No horizontal reduction until finish.
        unsafe {
            let mut a = _mm_setzero_si128();
            let mut b = a;
            for (u, v) in w
                .coefficients
                .as_chunks::<PACK>()
                .0
                .iter()
                .zip(x.pairs.as_chunks::<PACK>().0)
            {
                let pair = |at| {
                    _mm_madd_epi16(
                        _mm_loadu_si128(u.as_ptr().add(at).cast()),
                        _mm_loadu_si128(v.as_ptr().add(at).cast()),
                    )
                };
                a = _mm_add_epi32(a, pair(0));
                b = _mm_add_epi32(b, pair(SUMS));
            }
            let scale = _mm_set1_ps(w.scale * x.scale);
            for (dst, ints) in self
                .sums
                .as_chunks_mut::<{ SUMS / 2 }>()
                .0
                .iter_mut()
                .zip([a, b])
            {
                let values = _mm_mul_ps(scale, _mm_cvtepi32_ps(ints));
                _mm_storeu_ps(
                    dst.as_mut_ptr(),
                    _mm_add_ps(_mm_loadu_ps(dst.as_ptr()), values),
                );
            }
            if let Some(m) = w.minimum {
                let products = |at| {
                    _mm_madd_epi16(
                        _mm_loadu_si128(w.minima.as_ptr().add(at).cast()),
                        _mm_loadu_si128(x.sums.as_ptr().add(at).cast()),
                    )
                };
                let mut words = [0i32; SUMS / 2];
                _mm_storeu_si128(
                    words.as_mut_ptr().cast(),
                    _mm_add_epi32(products(0), products(SUMS)),
                );
                self.total -= (m * x.scale) * (words.into_iter().sum::<i32>() as f32);
            }
        }
    }
    pub fn finish(self) -> Option<f32> {
        let r = self.sums.into_iter().fold(self.total, |a, b| a + b);
        r.is_finite().then_some(r)
    }
}
