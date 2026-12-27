//! Exact address of a signed grid vector. No per-expert storage.
use super::*;

pub const ENTRIES_PER_BANK: usize = ENTRIES;
pub const MASK_BITS: usize = GRID;
pub const COEFFICIENTS: usize = GROUP;
pub const INDEX_COUNT: usize = GROUP_CODES;
pub const SIGN_BYTES: usize = GROUP_MASKS;
const _: () = {
    assert!(VECTORS * PATTERNS <= i16::MAX as usize);
    assert!(GRID == size_of::<i32>() && GRID == NIBBLE);
    assert!(VECTORS == 3 * ENTRIES);
};

// Magnitude and orientation address one four-byte word. The same pinned
// table underlies the reference reduction. Its domain includes both grids.
pub static VECTORS_BY_SIGN: [[i32; PATTERNS]; VECTORS] = {
    let mut bank = [[0; PATTERNS]; VECTORS];
    let mut code = 0;
    while code < VECTORS {
        let mut signs = 0;
        while signs < PATTERNS {
            let mut bytes = [0u8; GRID];
            let mut lane = 0;
            while lane < GRID {
                bytes[lane] = SIGNED[code][signs][lane] as u8;
                lane += 1;
            }
            bank[code][signs] = i32::from_le_bytes(bytes);
            signs += 1;
        }
        code += 1;
    }
    bank
};

pub struct Encoded<'a, const HIGH: bool> {
    codes: &'a [[u8; GROUP_CODES]],
    aux: &'a [u8],
    pub scale: f32,
}
impl<'a, const HIGH: bool> Encoded<'a, HIGH> {
    #[inline(always)]
    pub fn read(block: &'a [u8]) -> Option<Self> {
        let grid = if HIGH { Grid::Explicit } else { Grid::Indexed };
        if block.len() != grid.bytes() {
            return None;
        }
        let (codes, aux) = block[HALF..].split_at(CODES);
        Some(Self {
            codes: codes.as_chunks::<GROUP_CODES>().0,
            aux,
            scale: half(block)?,
        })
    }
    #[inline(always)]
    pub fn group(&self, g: usize) -> (&[u8; GROUP_CODES], u8, [u8; GROUP_MASKS], i16) {
        let (high, signs, factor) = fields::<HIGH>(self.aux, g);
        (&self.codes[g], high, signs, 1 + 2 * i16::from(factor))
    }
}
