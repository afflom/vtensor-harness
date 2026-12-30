//! A contiguous binary16 or bfloat16 span has one coordinate per word.
//! Conversion and ordered consumption share the same lane traversal.
use super::rows::{project_half, ORDERED};
use std::arch::x86_64::*;
const LANES: usize = size_of::<__m256>() / size_of::<f32>();
type Word = [u8; size_of::<u16>()];
type Pack = [Word; LANES];

#[derive(Clone, Copy)]
pub(super) enum View {
    Half,
    Brain,
}
impl View {
    #[inline(always)]
    fn scalar(self, bytes: Word) -> f32 {
        let word = u32::from(u16::from_ne_bytes(bytes));
        match self {
            Self::Half => project_half(word),
            Self::Brain => f32::from_bits(word << (u32::BITS - u16::BITS)),
        }
    }

    #[inline]
    fn visit(
        self,
        data: &[u8],
        n: usize,
        mut accept: impl FnMut(usize, [f32; LANES]),
        mut tail: impl FnMut(usize, f32),
    ) -> Option<()> {
        let (words, extra) = data.as_chunks::<{ size_of::<u16>() }>();
        if !extra.is_empty() || words.len() != n {
            return None;
        }
        let (packs, rest) = words.as_chunks::<LANES>();
        if matches!(self, Self::Half)
            && is_x86_feature_detected!("f16c")
            && is_x86_feature_detected!("avx")
        {
            // SAFETY: feature evidence is process-local. Each input is one
            // whole vector, even when the tensor view starts on an odd byte.
            unsafe {
                half_packs(packs, accept);
            }
        } else {
            for (i, pack) in packs.iter().enumerate() {
                accept(i * LANES, pack.map(|v| self.scalar(v)));
            }
        }
        for (i, &x) in rest.iter().enumerate() {
            tail(n - rest.len() + i, self.scalar(x));
        }
        Some(())
    }

    #[inline]
    pub(super) fn decode(self, data: &[u8], out: &mut [f32]) -> Option<()> {
        let n = out.len();
        let (whole, last) = out.split_at_mut(n - n % LANES);
        let start = whole.len();
        self.visit(
            data,
            n,
            |i, values| whole[i..i + LANES].copy_from_slice(&values),
            |i, value| last[i - start] = value,
        )
    }

    #[inline]
    pub(super) fn dot(self, stages: [u64; 4], data: &[u8], query: &[f32]) -> Option<f32> {
        if stages != ORDERED {
            return None;
        }
        let mut sum = 0.0_f64;
        let mut tail_products = [0.0; LANES];
        let start = query.len() - query.len() % LANES;
        self.visit(
            data,
            query.len(),
            |i, values| {
                let x = &query[i..i + LANES];
                let products: [f32; LANES] = core::array::from_fn(|j| values[j] * x[j]);
                for p in products {
                    sum += f64::from(p);
                }
            },
            |i, value| tail_products[i - start] = value * query[i],
        )?;
        for &p in &tail_products[..query.len() - start] {
            sum += f64::from(p);
        }
        let result = sum as f32;
        result.is_finite().then_some(result)
    }
}

#[target_feature(enable = "avx,f16c")]
unsafe fn half_packs(data: &[Pack], mut accept: impl FnMut(usize, [f32; LANES])) {
    const _: () = assert!(size_of::<Pack>() == size_of::<__m128i>());
    for (i, pack) in data.iter().enumerate() {
        // SAFETY: the load is unaligned and bounded by Pack. The store
        // writes exactly LANES binary32 words.
        let mut values = [0.; LANES];
        unsafe {
            let encoded = _mm_loadu_si128(pack.as_ptr().cast());
            _mm256_storeu_ps(values.as_mut_ptr(), _mm256_cvtph_ps(encoded));
        }
        accept(i * LANES, values);
    }
}
