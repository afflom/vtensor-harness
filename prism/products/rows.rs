// The K formats consist of eight groups. The eight independent sums and
// their ordered fold are part of Verdant's arithmetic, independent of ISA.
pub const SUMS: usize = u8::BITS as usize;
const GROUP: usize = u32::BITS as usize;
pub const LANES: usize = GROUP * SUMS;
const HALF_GROUP: usize = GROUP / 2;
const PARTS: usize = LANES / HALF_GROUP;
const NIBBLE: usize = u8::BITS as usize / 2;
const LOW: u8 = (1 << NIBBLE) - 1;
const SCALE_BITS: usize = 6; // GGML K_SCALE_SIZE packs pairs of six-bit factors.
const SCALE_MASK: u8 = (1 << SCALE_BITS) - 1;
const FACTORS: usize = 2 * SUMS * SCALE_BITS / u8::BITS as usize;
const HALF: usize = size_of::<u16>();
const LOW_BYTES: usize = LANES / 2;
const HIGH_BYTES: usize = LANES / u8::BITS as usize;
const _: () = {
    // Exact signed accumulation, including both negative endpoints.
    assert!((GROUP as i64) * (i16::MIN as i64) * (i8::MIN as i64) <= i32::MAX as i64);
    assert!((PARTS as i64) * (SCALE_MASK as i64) * -(i16::MIN as i64) <= i32::MAX as i64);
};

#[derive(Copy, Clone, Debug)]
pub enum Encoding {
    AffineFour,
    AffineFive,
    SignedSix,
}
impl Encoding {
    pub const fn bytes(self) -> usize {
        match self {
            Self::AffineFour => HALF * 2 + FACTORS + LOW_BYTES,
            Self::AffineFive => Self::AffineFour.bytes() + HIGH_BYTES,
            Self::SignedSix => LOW_BYTES + HIGH_BYTES * 2 + PARTS + HALF,
        }
    }
}

// IEEE binary16 storage. Subnormal fractions are exact multiples of 2^-24.
// Preserve the sign of zero. Reject non-finite model scales before use.
pub(crate) fn half(bytes: &[u8]) -> Option<f32> {
    let bits = u16::from_le_bytes([bytes[0], bytes[1]]) as u32;
    const FRAC: u32 = 10;
    const BIAS: u32 = 15;
    let sign = (bits >> (u16::BITS - 1)) << (u32::BITS - 1);
    let exponent = (bits >> FRAC) & (BIAS * 2 + 1);
    let fraction = bits & ((1 << FRAC) - 1);
    let mantissa = f32::MANTISSA_DIGITS - 1;
    let magnitude = match exponent {
        0 => (fraction as f32 * f32::from_bits((f32::MAX_EXP as u32 - BIAS - FRAC) << mantissa))
            .to_bits(),
        x if x > BIAS * 2 => return None,
        x => ((x + f32::MAX_EXP as u32 - 1 - BIAS) << mantissa) | (fraction << (mantissa - FRAC)),
    };
    Some(f32::from_bits(sign | magnitude))
}

pub struct Block {
    coefficients: [i16; LANES],
    minima: [i16; PARTS],
    scale: f32,
    minimum: Option<f32>,
}

impl Block {
    pub fn prepare(kind: Encoding, bytes: &[u8]) -> Option<Self> {
        if bytes.len() != kind.bytes() {
            return None;
        }
        let mut coefficients = [0; LANES];
        let mut minima = [0; PARTS];
        let (scale, minimum) = match kind {
            Encoding::AffineFour | Encoding::AffineFive => {
                let (header, low) = bytes.split_at(bytes.len() - LOW_BYTES);
                let (factors, high) = header[HALF * 2..].split_at(FACTORS);
                let high = match kind {
                    Encoding::AffineFive => Some(high),
                    _ => None,
                };
                // Verdant C1/C2 project the low six bits of the first
                // factor pairs and splice the remaining bit planes.
                let pairs = SUMS / 2;
                for (g, row) in coefficients.chunks_exact_mut(GROUP).enumerate() {
                    let i = g % pairs;
                    let a = factors[i];
                    let b = factors[pairs + i];
                    let c = factors[SUMS + i];
                    let (s, m) = if g < pairs {
                        (a & SCALE_MASK, b & SCALE_MASK)
                    } else {
                        (
                            (c & LOW) | ((a >> SCALE_BITS) << NIBBLE),
                            (c >> NIBBLE) | ((b >> SCALE_BITS) << NIBBLE),
                        )
                    };
                    let n = GROUP / HALF_GROUP;
                    minima[g * n..(g + 1) * n].fill(i16::from(m));
                    let start = (g / 2) * GROUP;
                    let shift = (g % 2) * NIBBLE;
                    for (l, c) in row.iter_mut().enumerate() {
                        let mut code = (low[start + l] >> shift) & LOW;
                        if let Some(plane) = high {
                            code |= ((plane[l] >> g) & 1) << NIBBLE;
                        }
                        *c = i16::from(s) * i16::from(code);
                    }
                }
                (half(bytes)?, Some(half(&bytes[HALF..])?))
            }
            Encoding::SignedSix => {
                let (low, tail) = bytes.split_at(LOW_BYTES);
                let (high, tail) = tail.split_at(HIGH_BYTES * 2);
                let (scales, d) = tail.split_at(PARTS);
                // C10/C11 select two high bits and one nibble per code.
                const PLANES: usize = SUMS / 2;
                const HIGH_BITS: usize = SCALE_BITS - NIBBLE;
                for (g, row) in coefficients.chunks_exact_mut(GROUP).enumerate() {
                    let bank = g / PLANES;
                    let plane = g % PLANES;
                    let start = (bank * (PLANES / 2) + plane % 2) * GROUP;
                    let shift = (plane / 2) * NIBBLE;
                    for (l, c) in row.iter_mut().enumerate() {
                        let lo = (low[start + l] >> shift) & LOW;
                        let hi = (high[bank * GROUP + l] >> (plane * HIGH_BITS))
                            & ((1 << HIGH_BITS) - 1);
                        let code = i16::from(lo | (hi << NIBBLE)) - (1 << (SCALE_BITS - 1));
                        *c = code * i16::from(scales[(g * GROUP + l) / HALF_GROUP] as i8);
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
    #[inline]
    pub fn apply(&mut self, w: &Block, d: f32, codes: &[i8; LANES], sums: &[i16; PARTS]) {
        let mut partial = [0_i32; SUMS];
        for (a, b) in w
            .coefficients
            .chunks_exact(SUMS)
            .zip(codes.chunks_exact(SUMS))
        {
            for j in 0..SUMS {
                partial[j] += i32::from(a[j]) * i32::from(b[j]);
            }
        }
        let scale = w.scale * d;
        for (s, t) in self.sums.iter_mut().zip(partial) {
            *s += scale * (t as f32);
        }
        if let Some(m) = w.minimum {
            let correction: i32 = w
                .minima
                .iter()
                .zip(sums)
                .map(|(&a, &b)| i32::from(a) * i32::from(b))
                .sum();
            self.total -= (m * d) * (correction as f32);
        }
    }
    pub fn finish(self) -> Option<f32> {
        let r = self.sums.into_iter().fold(self.total, |a, b| a + b);
        r.is_finite().then_some(r)
    }
}

// The typed vTensor matrix program requests ScalarF32.mul, Wide.widen,
// Wide.add and Wide.narrow. Other instruction sequences are not admitted.
pub const ORDERED: [u64; 4] = [2, 1, 0, 2];
pub fn ordered(stages: [u64; 4], weights: &[f32], input: &[f32]) -> Option<f32> {
    if stages != ORDERED || weights.len() != input.len() {
        return None;
    }
    const WIDTH: usize = size_of::<u128>() / size_of::<f32>();
    let (w, wt) = weights.as_chunks::<WIDTH>();
    let (x, xt) = input.as_chunks::<WIDTH>();
    let mut sum = 0.0_f64;
    for (a, b) in w.iter().zip(x) {
        let product: [f32; WIDTH] = core::array::from_fn(|i| a[i] * b[i]);
        for p in product {
            sum += f64::from(p);
        }
    }
    for (&a, &b) in wt.iter().zip(xt) {
        sum += f64::from(a * b);
    }
    let value = sum as f32;
    value.is_finite().then_some(value)
}
