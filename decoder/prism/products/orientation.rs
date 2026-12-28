// A magnitude coordinate selects a vector. A separate sign coordinate
// acts on its lanes. These tables belong to the immutable alphabet and
// are independent of the model positions, activation and selected route.
type Magnitude = i32;
type Mask = i64;
type Vectors = [[i8; GRID]; HALF_GROUP / GRID];
const SIGN_LANES: usize = u8::BITS as usize;
const MASKS: usize = HALF_GROUP / SIGN_LANES;
const COLUMNS: usize = HALF_GROUP / GRID;
const _: () = {
    assert!(size_of::<Magnitude>() == GRID);
    assert!(size_of::<Mask>() == SIGN_LANES);
    assert!(MASKS * SIGN_LANES == HALF_GROUP && COLUMNS * GRID == HALF_GROUP);
    assert!(GROUP_MASKS * SIGN_LANES == GROUP);
    assert!(SIGNS + (1 << SELECTOR) == TABLES.len());
    assert!(VECTORS * GRID == SIGNS);
};
static MAGNITUDES: [Magnitude; VECTORS] = {
    let mut out = [0; VECTORS];
    let mut i = 0;
    while i < VECTORS {
        let mut bytes = [0; GRID];
        let mut j = 0;
        while j < GRID {
            let value = TABLES[i * GRID + j];
            assert!(value <= i8::MAX as u8);
            bytes[j] = value;
            j += 1;
        }
        out[i] = Magnitude::from_le_bytes(bytes);
        i += 1;
    }
    out
};
const fn orientation(bits: usize) -> Mask {
    let mut bytes = [0; SIGN_LANES];
    let mut i = 0;
    while i < SIGN_LANES {
        bytes[i] = ((bits >> i & 1) as u8).wrapping_neg();
        i += 1;
    }
    Mask::from_le_bytes(bytes)
}
static EXPLICIT_MASK: [Mask; ENTRIES] = {
    let mut out = [0; ENTRIES];
    let mut i = 0;
    while i < out.len() {
        out[i] = orientation(i);
        i += 1;
    }
    out
};
static INDEXED_MASK: [Mask; 1 << SELECTOR] = {
    let mut out = [0; 1 << SELECTOR];
    let mut i = 0;
    while i < out.len() {
        out[i] = orientation(TABLES[SIGNS + i] as usize);
        i += 1;
    }
    out
};

// M is all zeros for a positive coordinate, all ones for a negative
// coordinate. Each lane computes (magnitude xor M) - M in the byte ring.
// Magnitudes are admitted in [0, i8::MAX], so the result is exact.
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline(always)]
fn orient(words: [Magnitude; COLUMNS], signs: [Mask; MASKS]) -> Vectors {
    use core::arch::wasm32::*;
    let [a, b, c, d] = words;
    let [lo, hi] = signs;
    let mask = i64x2(lo, hi);
    let signed = i8x16_sub(v128_xor(i32x4(a, b, c, d), mask), mask);
    // SAFETY: wasm lanes use little-endian byte order. Both types contain
    // exactly one register and admit every bit pattern.
    unsafe { core::mem::transmute::<v128, Vectors>(signed) }
}
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
#[inline(always)]
fn orient(words: [Magnitude; COLUMNS], signs: [Mask; MASKS]) -> Vectors {
    let masks = signs.map(Mask::to_le_bytes);
    core::array::from_fn(|index| {
        let values = words[index].to_le_bytes();
        core::array::from_fn(|lane| {
            let i = index * GRID + lane;
            let mask = masks[i / SIGN_LANES][i % SIGN_LANES];
            (values[lane] ^ mask).wrapping_sub(mask) as i8
        })
    })
}

#[inline(always)]
fn walk_grid<const EXPLICIT: bool>(w: &[u8], mut visit: impl FnMut(usize, Vectors, i16)) {
    let (coords, aux) = w[HALF..].split_at(CODES);
    for g in 0..SUMS {
        let (base, upper, masks, factor): (_, _, [Mask; GROUP_MASKS], _) = if EXPLICIT {
            let (high, tail) = aux.split_at(SUMS);
            let (signs, factors) = tail.split_at(SUMS * GROUP_MASKS);
            let f = factors[g / 2] >> ((g % 2) * NIBBLE) & LOW;
            let mask = signs.as_chunks::<GROUP_MASKS>().0[g].map(|i| EXPLICIT_MASK[i as usize]);
            (GRID_BYTES / GRID, high[g], mask, f)
        } else {
            let word = u32::from_le_bytes(aux.as_chunks::<{ size_of::<u32>() }>().0[g]);
            let signs = core::array::from_fn(|i| {
                INDEXED_MASK[(word as usize >> (i * SELECTOR)) & (INDEXED_MASK.len() - 1)]
            });
            (0, 0, signs, (word >> (u32::BITS - NIBBLE as u32)) as u8)
        };
        for j in 0..GROUP / HALF_GROUP {
            let words = core::array::from_fn(|k| {
                let i = j * COLUMNS + k;
                let code = usize::from(coords[g * GROUP_CODES + i])
                    + ENTRIES * usize::from((upper >> i) & 1);
                MAGNITUDES[base + code]
            });
            let signed = orient(words, masks.as_chunks::<MASKS>().0[j]);
            visit(
                g * (GROUP / HALF_GROUP) + j,
                signed,
                1 + 2 * i16::from(factor),
            );
        }
    }
}
