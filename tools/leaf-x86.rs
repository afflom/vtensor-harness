//! Exact signed nibble contraction for admitted AVX2 workers.
use super::product::{
    symbols::{basis, Alphabet, Block, Operand, GROUP_LANES, PACKED, RANKS},
    Grid, SUMS,
};
use std::arch::x86_64::*;
const _: () = {
    assert!(PACKED == size_of::<__m128i>() && RANKS == PACKED);
    assert!(GROUP_LANES == size_of::<__m256i>());
};
#[derive(Clone, Copy)]
pub enum View<'a> {
    Encoded(&'a [u8]),
    Resident(&'a [Block]),
}
#[derive(Clone, Copy)]
pub struct Kernel {
    grid: Grid,
    alphabet: Alphabet,
}
impl Kernel {
    pub fn admit(grid: Grid) -> Option<Self> {
        std::is_x86_feature_detected!("avx2").then(|| Self {
            grid,
            alphabet: basis(grid),
        })
    }
    #[allow(dead_code)]
    pub fn integer(self, w: &Block, x: &Operand) -> i32 {
        // SAFETY: only admit constructs this value, after feature detection.
        unsafe { dot(&self.alphabet, w, x) }
    }
    pub fn fold(
        self,
        weights: View<'_>,
        inputs: &[&[Operand]],
        start: usize,
        out: &mut [f32],
    ) -> Option<()> {
        if inputs.is_empty() || !out.len().is_multiple_of(inputs.len()) {
            return None;
        }
        let blocks = inputs[0].len();
        if blocks == 0 || inputs.iter().any(|x| x.len() != blocks) {
            return None;
        }
        let begin = start.checked_mul(blocks)?;
        let end = begin.checked_add((out.len() / inputs.len()).checked_mul(blocks)?)?;
        let bytes = self.grid.bytes();
        // SAFETY: AVX2 is an admission condition, checked slices contain
        // exactly one block per input block and output row.
        unsafe {
            match weights {
                View::Resident(w) => {
                    self.execute::<true, false>(&[], w.get(begin..end)?, &mut [], inputs, out)
                }
                View::Encoded(w) => self.execute::<false, false>(
                    w.get(begin.checked_mul(bytes)?..end.checked_mul(bytes)?)?,
                    &[],
                    &mut [],
                    inputs,
                    out,
                ),
            }
        }
    }
    /// A disjoint worker grant. Publish exactly the coordinates already
    /// decoded for this contraction, before the provider seals the leaf.
    pub fn publish(
        self,
        raw: &[u8],
        dst: &mut [Block],
        inputs: &[&[Operand]],
        out: &mut [f32],
    ) -> Option<()> {
        let blocks = inputs.first()?.len();
        if blocks == 0
            || inputs.iter().any(|x| x.len() != blocks)
            || !out.len().is_multiple_of(inputs.len())
            || (out.len() / inputs.len()).checked_mul(blocks)? != dst.len()
            || dst.len().checked_mul(self.grid.bytes())? != raw.len()
        {
            return None;
        }
        // SAFETY: AVX2 was admitted by the constructor. Both grants have
        // exactly the block count checked above and cannot alias.
        unsafe { self.execute::<false, true>(raw, &[], dst, inputs, out) }
    }
    #[target_feature(enable = "avx2")]
    unsafe fn execute<const PREPARED: bool, const PUBLISH: bool>(
        self,
        raw: &[u8],
        weights: &[Block],
        dst: &mut [Block],
        inputs: &[&[Operand]],
        out: &mut [f32],
    ) -> Option<()> {
        let mut j = 0;
        let bytes = self.grid.bytes();
        for row in out.chunks_exact_mut(inputs.len()) {
            row.fill(0.);
            for k in 0..inputs[0].len() {
                let local;
                let w = if PREPARED {
                    &weights[j]
                } else {
                    local = Block::read(self.grid, &raw[j * bytes..(j + 1) * bytes])?;
                    if PUBLISH {
                        dst[j] = local;
                    }
                    &local
                };
                for (y, x) in row.iter_mut().zip(inputs) {
                    let a = &x[k];
                    let n = unsafe { dot(&self.alphabet, w, a) };
                    *y += (w.scale * a.scale) * (n as f32);
                }
                j += 1;
            }
            for y in row {
                *y = self.grid.normalize(*y)?;
            }
        }
        Some(())
    }
}

#[target_feature(enable = "avx2")]
unsafe fn dot(alphabet: &Alphabet, w: &Block, x: &Operand) -> i32 {
    // SAFETY: fixed array widths are checked above, and the loads permit
    // unaligned addresses. The signed basis excludes -128. Move the Q8
    // sign to the coefficient so that abs(-128) is an unsigned 128.
    unsafe {
        let table = _mm256_broadcastsi128_si256(_mm_loadu_si128(alphabet.as_ptr().cast()));
        let mut total = _mm256_setzero_si256();
        for i in 0..SUMS {
            let lo = _mm_loadu_si128(w.ranks[i].as_ptr().cast());
            let hi = _mm_srli_epi16::<4>(lo);
            let ranks = _mm256_set_m128i(hi, lo);
            let mask = _mm256_set1_epi8((RANKS - 1) as i8);
            let values = _mm256_shuffle_epi8(table, _mm256_and_si256(ranks, mask));
            let codes = _mm256_loadu_si256(x.codes[i].as_ptr().cast());
            let signed = _mm256_sign_epi8(values, codes);
            let pairs = _mm256_maddubs_epi16(_mm256_abs_epi8(codes), signed);
            let factor = _mm256_set1_epi16(i16::from(w.factors[i]));
            total = _mm256_add_epi32(total, _mm256_madd_epi16(pairs, factor));
        }
        let mut sums = [0i32; size_of::<__m256i>() / size_of::<i32>()];
        _mm256_storeu_si256(sums.as_mut_ptr().cast(), total);
        sums.into_iter().sum()
    }
}
