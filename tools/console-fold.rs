//! The imported operation is the unmodified Console guest. The host owns
//! GGUF decoding, group scaling and the ordered floating-point reduction.
use super::{packed::*, LANES, SUMS};

pub struct Compact {
    scale: f32,
    groups: [([i32; INDEX_COUNT], i16); SUMS],
}

impl Compact {
    pub fn read<const HIGH: bool>(raw: &[u8]) -> Option<Self> {
        let block = Encoded::<HIGH>::read(raw)?;
        let groups = core::array::from_fn(|g| {
            let (codes, high, signs, factor) = block.group(g);
            let vectors = core::array::from_fn(|i| {
                let bank = if HIGH {
                    1 + ((high >> i) & 1) as usize
                } else {
                    0
                };
                let sign = signs[i / 2] >> ((i % 2) * MASK_BITS) & super::LOW;
                VECTORS_BY_SIGN[bank * ENTRIES_PER_BANK + codes[i] as usize][sign as usize]
            });
            (vectors, factor)
        });
        Some(Self {
            scale: block.scale,
            groups,
        })
    }

    pub fn term(&self, scale: f32, input: &[i8; LANES]) -> f32 {
        let mut total = 0i32;
        for ((vectors, factor), x) in self.groups.iter().zip(input.as_chunks::<COEFFICIENTS>().0) {
            let mut group = 0i32;
            for (&v, bytes) in vectors.iter().zip(x.as_chunks::<{ size_of::<i32>() }>().0) {
                let value = i32::from_le_bytes(bytes.map(|b| b as u8));
                // Both arguments are by value. No memory or pointers cross
                // the independently instantiated guest boundary.
                group += crate::contribution(v, value);
            }
            total += group * i32::from(*factor);
        }
        (self.scale * scale) * total as f32
    }
}

pub const CONTRIBUTIONS: usize = SUMS * INDEX_COUNT;
