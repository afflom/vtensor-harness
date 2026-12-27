// The K formats consist of eight groups. The eight independent sums and
// their ordered fold are part of Verdant's arithmetic, independent of ISA.
pub const SUMS: usize = u8::BITS as usize;
const GROUP: usize = u32::BITS as usize;
pub const LANES: usize = GROUP * SUMS;
const HALF_GROUP: usize = GROUP / 2;
pub const PARTS: usize = LANES / HALF_GROUP;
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

// Q8_0 is one signed group prefixed by its IEEE binary16 scale.
pub const Q8_WIDTH: usize = GROUP;
pub const Q8_BYTES: usize = HALF + Q8_WIDTH;
pub struct Q8 {
    scale: f32,
    codes: [i16; Q8_WIDTH],
}
impl Q8 {
    pub fn prepare(bytes: &[u8]) -> Option<Self> {
        let bytes: &[u8; Q8_BYTES] = bytes.try_into().ok()?;
        let codes: &[u8; Q8_WIDTH] = bytes[HALF..].try_into().ok()?;
        Some(Self {
            scale: half(bytes)?,
            codes: codes.map(|x| i16::from(x as i8)),
        })
    }
    #[inline]
    pub fn term(&self, scale: u16, codes: &[i8; Q8_WIDTH]) -> Option<f32> {
        Some(self.product(half(&scale.to_le_bytes())?, codes))
    }
    #[inline]
    pub fn product(&self, scale: f32, codes: &[i8; Q8_WIDTH]) -> f32 {
        (self.scale * scale) * (integer_product(&self.codes, codes) as f32)
    }
}

// GGML IQ3 stores four coefficients per grid entry. A compact block
// packs the odd scale and parity-coded sign selectors into one u32 per
// group. The explicit form stores the ninth grid bit and signs separately.
const GRID: usize = size_of::<u32>();
const ENTRIES: usize = 1 << u8::BITS;
const GRID_BYTES: usize = GRID * ENTRIES;
const SIGNS: usize = GRID_BYTES * (1 + 2);
const TABLES: &[u8; SIGNS + ENTRIES / 2] = include_bytes!("grid.bin");
const CODES: usize = LANES / GRID;
const GROUP_CODES: usize = GROUP / GRID;
const GROUP_MASKS: usize = GROUP / u8::BITS as usize;
const SELECTOR: usize = u8::BITS as usize - 1;
const _: () = assert!(
    GROUP_MASKS * SELECTOR + NIBBLE == u32::BITS as usize && GROUP_CODES == u8::BITS as usize
);

#[derive(Clone, Copy, Debug)]
pub enum Grid {
    Indexed,
    Explicit,
}
impl Grid {
    pub const fn bytes(self) -> usize {
        HALF + CODES
            + match self {
                Self::Indexed => SUMS * size_of::<u32>(),
                Self::Explicit => SUMS + SUMS * GROUP_MASKS + SUMS / 2,
            }
    }
    pub fn normalize(self, total: f32) -> Option<f32> {
        // The compact format scales each odd multiplier by one grid unit.
        let x = match self {
            Self::Indexed => total / (GRID as f32),
            Self::Explicit => total,
        };
        x.is_finite().then_some(x)
    }
}
// A grid code and its sign nibble identify a complete signed coefficient
// vector. Derive the finite table from the verified grid at compile time.
const PATTERNS: usize = 1 << GRID;
const VECTORS: usize = SIGNS / GRID;
static SIGNED: [[[i8; GRID]; PATTERNS]; VECTORS] = {
    let mut out = [[[0; GRID]; PATTERNS]; VECTORS];
    let mut code = 0;
    while code < VECTORS {
        let mut mask = 0;
        while mask < PATTERNS {
            let mut lane = 0;
            while lane < GRID {
                let value = TABLES[code * GRID + lane];
                assert!(value <= i8::MAX as u8);
                out[code][mask][lane] = if mask & (1 << lane) == 0 {
                    value as i8
                } else {
                    -(value as i8)
                };
                lane += 1;
            }
            mask += 1;
        }
        code += 1;
    }
    out
};

pub struct Expert {
    scale: f32,
    coefficients: [i16; LANES],
}
impl Expert {
    pub fn prepare(format: Grid, block: &[u8]) -> Option<Self> {
        if block.len() != format.bytes() {
            return None;
        }
        let scale = half(block)?;
        let (codes, aux) = block[HALF..].split_at(CODES);
        let mut coefficients = [0; LANES];
        for (g, dst) in coefficients
            .as_chunks_mut::<GROUP>()
            .0
            .iter_mut()
            .enumerate()
        {
            let (base, upper, mask, multiplier) = match format {
                Grid::Indexed => {
                    let word = u32::from_le_bytes(aux.as_chunks::<GRID>().0[g]);
                    let signs: [u8; GROUP_MASKS] = core::array::from_fn(|i| {
                        TABLES[SIGNS + ((word as usize >> (i * SELECTOR)) & (ENTRIES / 2 - 1))]
                    });
                    (
                        0,
                        0,
                        signs,
                        1 + 2 * (word >> (u32::BITS - NIBBLE as u32)) as i16,
                    )
                }
                Grid::Explicit => {
                    let (high, tail) = aux.split_at(SUMS);
                    let (masks, factors) = tail.split_at(SUMS * GROUP_MASKS);
                    let factor = (factors[g / 2] >> ((g % 2) * NIBBLE)) & LOW;
                    (
                        GRID_BYTES,
                        high[g],
                        masks.as_chunks::<GROUP_MASKS>().0[g],
                        1 + 2 * i16::from(factor),
                    )
                }
            };
            for (i, lanes) in dst.as_chunks_mut::<GRID>().0.iter_mut().enumerate() {
                let code = usize::from(codes[g * GROUP_CODES + i])
                    + ENTRIES * usize::from((upper >> i) & 1);
                let bits = mask[i / 2] >> ((i % 2) * GRID);
                let signed = SIGNED[base / GRID + code][usize::from(bits) & (PATTERNS - 1)];
                *lanes = signed.map(|value| i16::from(value) * multiplier);
            }
        }
        Some(Self {
            scale,
            coefficients,
        })
    }
    #[inline]
    pub fn term(&self, d: f32, x: &[i8; LANES]) -> f32 {
        (self.scale * d) * (integer_product(&self.coefficients, x) as f32)
    }
}
// Q8 and IQ3 share one exact integer contraction. Partitioning is free
// inside the signed bound. Scale and round only the completed block.
#[inline(always)]
fn integer_product<const N: usize>(weight: &[i16; N], input: &[i8; N]) -> i32 {
    const {
        assert!(N as i64 * i16::MIN as i64 * i8::MIN as i64 <= i32::MAX as i64);
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        use core::arch::wasm32::*;
        const WIDTH: usize = size_of::<v128>() / size_of::<i16>();
        const {
            assert!(N.is_multiple_of(WIDTH));
        }
        let mut total = i32x4_splat(0);
        for (w, x) in weight
            .as_chunks::<WIDTH>()
            .0
            .iter()
            .zip(input.as_chunks::<WIDTH>().0)
        {
            let a = i16x8(w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7]);
            let b = i16x8(
                x[0].into(),
                x[1].into(),
                x[2].into(),
                x[3].into(),
                x[4].into(),
                x[5].into(),
                x[6].into(),
                x[7].into(),
            );
            total = i32x4_add(total, i32x4_dot_i16x8(a, b));
        }
        i32x4_extract_lane::<0>(total)
            + i32x4_extract_lane::<1>(total)
            + i32x4_extract_lane::<2>(total)
            + i32x4_extract_lane::<3>(total)
    }
    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    {
        weight
            .iter()
            .zip(input)
            .map(|(&a, &b)| i32::from(a) * i32::from(b))
            .sum()
    }
}
