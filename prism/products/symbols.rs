//! The admitted IQ3 grids each span a signed nibble alphabet. Bind the
//! ranks at compile time and factor each group into its even and odd lanes.
//! Only exact integer work moves across the permutation.
use super::*;

pub const GROUP_LANES: usize = GROUP;
pub const PACKED: usize = GROUP / 2;
pub const RANKS: usize = 1 << NIBBLE;
const MAGNITUDES: usize = RANKS / 2;
const _: () = assert!(GROUP == 2 * RANKS && GRID * NIBBLE == u16::BITS as usize);
pub type Alphabet = [i8; RANKS];

const fn alphabet(start: usize, end: usize) -> Alphabet {
    let mut result = [0i8; RANKS];
    let mut n = 0;
    let mut i = start;
    while i < end {
        let value = TABLES[i];
        assert!(value > 0 && value <= i8::MAX as u8);
        // Both pair terms fit the signed maddubs accumulator for -128.
        assert!(4 * (value as i32) * (-(i8::MIN as i32)) <= i16::MAX as i32);
        let mut j = 0;
        while j < n && result[j] != value as i8 {
            j += 1;
        }
        if j == n {
            assert!(n < MAGNITUDES);
            result[n] = value as i8;
            result[n + MAGNITUDES] = -(value as i8);
            n += 1;
        }
        i += 1;
    }
    assert!(n == MAGNITUDES);
    result
}
const INDEXED: Alphabet = alphabet(0, GRID_BYTES);
const EXPLICIT: Alphabet = alphabet(GRID_BYTES, SIGNS);
pub const fn basis(grid: Grid) -> Alphabet {
    match grid {
        Grid::Indexed => INDEXED,
        Grid::Explicit => EXPLICIT,
    }
}

// The original two grid domains remain disjoint even at equal ranks.
static WORDS: [[u16; PATTERNS]; VECTORS] = {
    let mut map = [[0; PATTERNS]; VECTORS];
    let mut c = 0;
    while c < VECTORS {
        let values = if c < ENTRIES { INDEXED } else { EXPLICIT };
        let mut mag = 0;
        let mut lane = 0;
        while lane < GRID {
            let mut i = 0;
            while values[i] != TABLES[c * GRID + lane] as i8 {
                i += 1;
            }
            mag |= (i as u16) << (lane * NIBBLE);
            lane += 1;
        }
        let mut signs = 0;
        while signs < PATTERNS {
            let mut word = mag;
            let mut j = 0;
            while j < GRID {
                word |= ((((signs >> j) & 1) * MAGNITUDES) as u16) << (j * NIBBLE);
                j += 1;
            }
            map[c][signs] = word;
            signs += 1;
        }
        c += 1;
    }
    map
};

#[derive(Clone, Copy)]
pub struct Block {
    pub ranks: [[u8; PACKED]; SUMS],
    pub factors: [u8; SUMS],
    pub scale: f32,
}
const _: () = assert!(size_of::<Block>() == size_of::<IndexBlock>());
impl Block {
    pub const EMPTY: Self = Self {
        ranks: [[0; PACKED]; SUMS],
        factors: [0; SUMS],
        scale: 0.,
    };
    #[inline]
    pub fn read(grid: Grid, block: &[u8]) -> Option<Self> {
        if block.len() != grid.bytes() {
            return None;
        }
        match grid {
            Grid::Indexed => Self::decode::<false>(block),
            Grid::Explicit => Self::decode::<true>(block),
        }
    }
    #[inline(always)]
    fn decode<const HIGH: bool>(block: &[u8]) -> Option<Self> {
        let mut dst = Self::EMPTY;
        dst.scale = half(block)?;
        let (codes, aux) = block[HALF..].split_at(CODES);
        for g in 0..SUMS {
            let (high, signs, factor) = fields::<HIGH>(aux, g);
            dst.factors[g] = 1 + 2 * factor;
            for i in 0..GROUP_CODES {
                let code = usize::from(codes[g * GROUP_CODES + i])
                    + if HIGH {
                        ENTRIES * (1 + usize::from((high >> i) & 1))
                    } else {
                        0
                    };
                let bits = usize::from(signs[i / 2] >> ((i % 2) * GRID)) & (PATTERNS - 1);
                let [a, b] = WORDS[code][bits].to_le_bytes();
                dst.ranks[g][i * 2] = a;
                dst.ranks[g][i * 2 + 1] = b;
            }
        }
        Some(dst)
    }
    pub fn integer(&self, alphabet: &Alphabet, input: &Operand) -> i32 {
        let mut total = 0;
        for g in 0..SUMS {
            let mut dot = 0;
            let x = &input.codes[g];
            let ranks = &self.ranks[g];
            #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
            {
                use core::arch::wasm32::*;
                let load = |v: [i8; RANKS]| {
                    i8x16(
                        v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11],
                        v[12], v[13], v[14], v[15],
                    )
                };
                let w = load(*alphabet);
                let ids = load(ranks.map(|v| v as i8));
                let lo = i8x16_swizzle(w, v128_and(ids, i8x16_splat(LOW as i8)));
                let hi = i8x16_swizzle(w, u8x16_shr(ids, NIBBLE as u32));
                let pair =
                    |a, b| i16x8_add(i16x8_extmul_low_i8x16(a, b), i16x8_extmul_high_i8x16(a, b));
                let y = i16x8_add(
                    pair(lo, load(x[..PACKED].try_into().unwrap())),
                    pair(hi, load(x[PACKED..].try_into().unwrap())),
                );
                let sums = i32x4_extadd_pairwise_i16x8(y);
                dot += i32x4_extract_lane::<0>(sums)
                    + i32x4_extract_lane::<1>(sums)
                    + i32x4_extract_lane::<2>(sums)
                    + i32x4_extract_lane::<3>(sums);
            }
            #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
            for (i, &r) in ranks.iter().enumerate() {
                dot += i32::from(alphabet[(r & LOW) as usize]) * i32::from(x[i])
                    + i32::from(alphabet[(r >> NIBBLE) as usize]) * i32::from(x[PACKED + i]);
            }
            total += dot * i32::from(self.factors[g]);
        }
        total
    }
}

// A Q8 activation supplies both halves of the same signed-vector basis.
// Scale is a separate dependency of the final ordered reduction.
#[derive(Clone, Copy)]
pub struct Operand {
    pub codes: [[i8; GROUP]; SUMS],
    pub scale: f32,
}
impl Operand {
    pub fn new(codes: &[i8; LANES], scale: f32) -> Option<Self> {
        if !scale.is_finite() {
            return None;
        }
        let mut dst = Self {
            codes: [[0; GROUP]; SUMS],
            scale,
        };
        for (group, x) in dst.codes.iter_mut().zip(codes.as_chunks::<GROUP>().0) {
            for i in 0..PACKED {
                group[i] = x[2 * i];
                group[i + PACKED] = x[2 * i + 1];
            }
        }
        Some(dst)
    }
    pub fn matches(&self, codes: &[i8; LANES]) -> bool {
        self.codes
            .iter()
            .zip(codes.as_chunks::<GROUP>().0)
            .all(|(group, x)| {
                (0..PACKED).all(|i| group[i] == x[2 * i] && group[PACKED + i] == x[2 * i + 1])
            })
    }
}
pub struct Sealed<B> {
    key: Coordinate,
    blocks: B,
}
impl<B: AsMut<[Block]> + AsRef<[Block]>> Sealed<B> {
    pub fn prepare(key: Coordinate, bytes: &[u8], mut blocks: B) -> Option<Self> {
        key.encoded(bytes)?;
        if blocks.as_mut().len() != key.blocks() {
            return None;
        }
        for (dst, src) in blocks
            .as_mut()
            .iter_mut()
            .zip(bytes.chunks_exact(key.grid().bytes()))
        {
            *dst = Block::read(key.grid(), src)?;
        }
        Some(Self { key, blocks })
    }
    pub fn blocks(&self) -> &[Block] {
        self.blocks.as_ref()
    }
    pub fn key(&self) -> Coordinate {
        self.key
    }
}
