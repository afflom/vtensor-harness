//! Storage access for the generated contraction loops. Each operand view
//! borrows a packet. No widened coefficient slab or activation copy exists.
#![allow(unused_parens)]
use super::*;
const WORD: usize = size_of::<f32>();
const PACKET: usize = WORD + LANES + PARTS * size_of::<i16>();
type Parts = [i32; SUMS];
type Codes = [u8; HALF_GROUP];
const _: () = {
    // Two signed int8 products in a grouped lane, or two grid products.
    // The signed grid alphabet fits in 7 magnitude bits by construction.
    assert!(2 * (i8::MAX as i32) * -(i8::MIN as i32) <= i16::MAX as i32);
    assert!(
        (LANES as i64) * (i8::MAX as i64) * -(i8::MIN as i64) * (2 * LOW as i64 + 1)
            <= i32::MAX as i64
    );
    assert!((GROUP as i64) * (1 << (SCALE_BITS - 1)) * 128 * 128 <= i32::MAX as i64);
    assert!(LANES == PARTS * HALF_GROUP && HALF_GROUP == SUMS * 2);
    assert!(GROUP == 2 * HALF_GROUP && GRID * GROUP_CODES == GROUP);
};

#[inline(always)]
fn read_plain(w: &[u8; WORD], x: &[u8; WORD]) -> Option<(f32, f32)> {
    Some((f32::from_le_bytes(*w), f32::from_le_bytes(*x)))
}
#[inline(always)]
fn read_bfloat(w: &[u8; HALF], x: &[u8; WORD]) -> Option<(f32, f32)> {
    Some((
        f32::from_bits(u32::from(u16::from_le_bytes(*w)) << u16::BITS),
        f32::from_le_bytes(*x),
    ))
}
#[inline(always)]
fn read_symmetric(w: &[u8; Q8_BYTES], x: &[u8; Q8_BYTES]) -> Option<(f32, f32, i32)> {
    let dot = lanes::symmetric(&w[HALF..], &x[HALF..]);
    Some((half(w)?, half(x)?, dot))
}
#[inline(always)]
fn packet(x: &[u8; PACKET]) -> (f32, &[Codes; PARTS], &[[u8; HALF]; PARTS]) {
    let (s, rest) = x.split_at(WORD);
    let (codes, sums) = rest.split_at(LANES);
    (
        f32::from_le_bytes(s.try_into().unwrap()),
        codes.as_chunks().0.try_into().unwrap(),
        sums.as_chunks().0.try_into().unwrap(),
    )
}

// Quotient by the ordered final lane. Positions i and i+SUMS can be
// combined before the common integer multiplier is applied.
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod lanes {
    use super::*;
    use core::arch::wasm32::*;
    pub type Vector = v128;
    pub fn bytes(x: Vector) -> Codes {
        // SAFETY: the vector contains exactly one register of initialized bytes.
        unsafe { core::mem::transmute(x) }
    }
    #[inline(always)]
    pub fn symmetric(w: &[u8], x: &[u8]) -> i32 {
        // Two full-range Q8 products can sum to +32768. Widen before adding.
        let mut acc = i32x4_splat(0);
        for (w, x) in w.as_chunks().0.iter().zip(x.as_chunks().0) {
            let (w, x) = (load(w), load(x));
            acc = i32x4_add(
                acc,
                i32x4_dot_i16x8(i16x8_extend_low_i8x16(w), i16x8_extend_low_i8x16(x)),
            );
            acc = i32x4_add(
                acc,
                i32x4_dot_i16x8(i16x8_extend_high_i8x16(w), i16x8_extend_high_i8x16(x)),
            );
        }
        i32x4_extract_lane::<0>(acc)
            + i32x4_extract_lane::<1>(acc)
            + i32x4_extract_lane::<2>(acc)
            + i32x4_extract_lane::<3>(acc)
    }
    pub struct Totals(pub(super) v128, pub(super) v128);
    pub fn zero() -> Totals {
        Totals(i32x4_splat(0), i32x4_splat(0))
    }
    #[inline(always)]
    pub fn load(x: &Codes) -> Vector {
        // SAFETY: one unaligned SIMD register fits exactly in Codes.
        const {
            assert!(size_of::<Codes>() == size_of::<v128>());
        }
        unsafe { v128_load(x.as_ptr().cast()) }
    }
    #[inline(always)]
    pub fn extract(lo: Vector, ls: usize, hi: Vector, hs: usize, bits: usize, bias: u8) -> Vector {
        let a = v128_and(planes::right(lo, ls as u32), u8x16_splat(LOW));
        let b = v128_and(planes::right(hi, hs as u32), u8x16_splat((1 << bits) - 1));
        u8x16_sub(v128_or(a, planes::left(b, NIBBLE as u32)), u8x16_splat(bias))
    }
    #[inline(always)]
    pub(super) fn pair(w: Vector, x: Vector) -> Vector {
        i16x8_add(i16x8_extmul_low_i8x16(w, x), i16x8_extmul_high_i8x16(w, x))
    }
    #[inline(always)]
    pub fn apply(s: &mut Totals, w: Vector, x: &Codes, factor: i16) {
        let p = pair(w, load(x));
        let f = i16x8_splat(factor);
        s.0 = i32x4_add(s.0, i32x4_extmul_low_i16x8(p, f));
        s.1 = i32x4_add(s.1, i32x4_extmul_high_i16x8(p, f));
    }
    pub fn finish(s: Totals) -> Parts {
        [
            i32x4_extract_lane::<0>(s.0),
            i32x4_extract_lane::<1>(s.0),
            i32x4_extract_lane::<2>(s.0),
            i32x4_extract_lane::<3>(s.0),
            i32x4_extract_lane::<0>(s.1),
            i32x4_extract_lane::<1>(s.1),
            i32x4_extract_lane::<2>(s.1),
            i32x4_extract_lane::<3>(s.1),
        ]
    }
    #[inline(always)]
    pub fn grid(s: &mut Totals, codes: impl Fn(usize) -> [i8; GRID], x: &Codes, factor: i16) {
        let a = i32x4(
            i32::from_le_bytes(codes(0).map(|v| v as u8)),
            i32::from_le_bytes(codes(1).map(|v| v as u8)),
            i32::from_le_bytes(codes(2).map(|v| v as u8)),
            i32::from_le_bytes(codes(3).map(|v| v as u8)),
        );
        let terms = i32x4_dot_i16x8(pair(a, load(x)), i16x8_splat(factor));
        s.0 = i32x4_add(s.0, terms);
    }
}
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
mod lanes {
    pub fn symmetric(w: &[u8], x: &[u8]) -> i32 {
        w.iter()
            .zip(x)
            .map(|(&a, &b)| i32::from(a as i8) * i32::from(b as i8))
            .sum()
    }
    use super::*;
    pub type Vector = Codes;
    pub fn bytes(x: Vector) -> Codes {
        x
    }
    pub type Totals = Parts;
    pub fn zero() -> Totals {
        [0; SUMS]
    }
    pub fn load(x: &Codes) -> Vector {
        *x
    }
    pub fn extract(lo: Vector, ls: usize, hi: Vector, hs: usize, bits: usize, bias: u8) -> Vector {
        core::array::from_fn(|i| {
            ((lo[i] >> ls & LOW) | (((hi[i] >> hs) & ((1 << bits) - 1)) << NIBBLE))
                .wrapping_sub(bias)
        })
    }
    pub fn apply(s: &mut Totals, w: Vector, x: &Codes, factor: i16) {
        for i in 0..HALF_GROUP {
            s[i % SUMS] += i32::from(w[i] as i8) * i32::from(x[i] as i8) * i32::from(factor);
        }
    }
    pub fn finish(s: Totals) -> Parts {
        s
    }
    pub fn grid(s: &mut Totals, codes: impl Fn(usize) -> [i8; GRID], x: &Codes, factor: i16) {
        for (i, input) in x.as_chunks::<GRID>().0.iter().enumerate() {
            for (&w, &v) in codes(i).iter().zip(input) {
                s[0] += i32::from(w) * i32::from(v as i8) * i32::from(factor);
            }
        }
    }
}

#[inline(always)]
fn walk_affine<const HIGH: bool>(w: &[u8], mut visit: impl FnMut(usize, lanes::Vector, i16, u8)) {
    let (header, low) = w.split_at(w.len() - LOW_BYTES);
    let (factors, high) = header[2 * HALF..].split_at(FACTORS);
    let low = low.as_chunks::<HALF_GROUP>().0;
    let high = high.as_chunks::<HALF_GROUP>().0;
    const PAIRS: usize = SUMS / 2;
    for g in 0..SUMS {
        let i = g % PAIRS;
        let (a, b, c) = (factors[i], factors[PAIRS + i], factors[SUMS + i]);
        let (s, m) = if g < PAIRS {
            (a & SCALE_MASK, b & SCALE_MASK)
        } else {
            (
                (c & LOW) | ((a >> SCALE_BITS) << NIBBLE),
                (c >> NIBBLE) | ((b >> SCALE_BITS) << NIBBLE),
            )
        };
        for j in 0..GROUP / HALF_GROUP {
            let pos = g * (GROUP / HALF_GROUP) + j;
            let lo = lanes::load(&low[(g / 2) * (GROUP / HALF_GROUP) + j]);
            let hi = if HIGH { lanes::load(&high[j]) } else { lo };
            let decoded = lanes::extract(lo, (g % 2) * NIBBLE, hi, g, HIGH as usize, 0);
            visit(pos, decoded, i16::from(s), m);
        }
    }
}
#[inline(always)]
fn affine<const HIGH: bool>(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    let (d, codes, sums) = packet(x);
    let mut parts = lanes::zero();
    let mut correction = 0_i32;
    walk_affine::<HIGH>(w, |pos, decoded, s, m| {
        lanes::apply(&mut parts, decoded, &codes[pos], s);
        correction += i32::from(m) * i32::from(i16::from_le_bytes(sums[pos]));
    });
    Some((
        half(w)?,
        d,
        lanes::finish(parts),
        half(&w[HALF..])?,
        correction,
    ))
}
#[inline(always)]
fn read_affine_four(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    affine::<false>(w, x)
}
#[inline(always)]
fn read_affine_five(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    affine::<true>(w, x)
}

#[inline(always)]
fn walk_six(w: &[u8], mut visit: impl FnMut(usize, lanes::Vector, i16)) {
    let (low, tail) = w.split_at(LOW_BYTES);
    let (high, tail) = tail.split_at(HIGH_BYTES * 2);
    let scales = &tail[..PARTS];
    let low = low.as_chunks::<HALF_GROUP>().0;
    let high = high.as_chunks::<HALF_GROUP>().0;
    const PLANES: usize = SUMS / 2;
    const BITS: usize = SCALE_BITS - NIBBLE;
    for g in 0..SUMS {
        let (bank, plane) = (g / PLANES, g % PLANES);
        for j in 0..GROUP / HALF_GROUP {
            let pos = g * (GROUP / HALF_GROUP) + j;
            let lo =
                lanes::load(&low[(bank * (PLANES / 2) + plane % 2) * (GROUP / HALF_GROUP) + j]);
            let hi = lanes::load(&high[bank * (GROUP / HALF_GROUP) + j]);
            let decoded = lanes::extract(
                lo,
                plane / 2 * NIBBLE,
                hi,
                plane * BITS,
                BITS,
                1 << (SCALE_BITS - 1),
            );
            visit(pos, decoded, i16::from(scales[pos] as i8));
        }
    }
}
#[inline(always)]
fn read_signed_six(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts)> {
    let (d, codes, _) = packet(x);
    let mut parts = lanes::zero();
    walk_six(w, |pos, decoded, s| {
        lanes::apply(&mut parts, decoded, &codes[pos], s)
    });
    Some((half(&w[w.len() - HALF..])?, d, lanes::finish(parts)))
}

#[inline(always)]
fn walk_grid<const EXPLICIT: bool>(
    w: &[u8],
    mut visit: impl FnMut(usize, [[i8; GRID]; HALF_GROUP / GRID], i16),
) {
    let (coords, aux) = w[HALF..].split_at(CODES);
    for g in 0..SUMS {
        let (base, upper, masks, factor) = if EXPLICIT {
            let (high, tail) = aux.split_at(SUMS);
            let (signs, factors) = tail.split_at(SUMS * GROUP_MASKS);
            let f = factors[g / 2] >> ((g % 2) * NIBBLE) & LOW;
            (
                GRID_BYTES / GRID,
                high[g],
                signs.as_chunks::<GROUP_MASKS>().0[g],
                f,
            )
        } else {
            let word = u32::from_le_bytes(aux.as_chunks::<GRID>().0[g]);
            let signs = core::array::from_fn(|i| {
                TABLES[SIGNS + ((word as usize >> (i * SELECTOR)) & (ENTRIES / 2 - 1))]
            });
            (0, 0, signs, (word >> (u32::BITS - NIBBLE as u32)) as u8)
        };
        for j in 0..GROUP / HALF_GROUP {
            let signed = |k: usize| {
                let i = j * (HALF_GROUP / GRID) + k;
                let code = usize::from(coords[g * GROUP_CODES + i])
                    + ENTRIES * usize::from((upper >> i) & 1);
                let sign = masks[i / 2] >> ((i % 2) * GRID);
                SIGNED[base + code][usize::from(sign) & (PATTERNS - 1)]
            };
            visit(
                g * (GROUP / HALF_GROUP) + j,
                core::array::from_fn(signed),
                1 + 2 * i16::from(factor),
            );
        }
    }
}
#[inline(always)]
fn expert<const EXPLICIT: bool>(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, i32)> {
    let (d, codes, _) = packet(x);
    let mut parts = lanes::zero();
    walk_grid::<EXPLICIT>(w, |pos, vectors, factor| {
        lanes::grid(&mut parts, |i| vectors[i], &codes[pos], factor);
    });
    Some((half(w)?, d, lanes::finish(parts).into_iter().sum()))
}
#[inline(always)]
fn read_explicit(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, i32)> {
    expert::<true>(w, x)
}
#[inline(always)]
fn read_indexed(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, i32)> {
    expert::<false>(w, x)
}
// Each visit emits a consecutive, logical half group. This is a register
// view of the same planes consumed by the integer kernels above.
type Values = [i32; HALF_GROUP];
#[inline(always)]
fn visit_symmetric(w: &[u8], mut emit: impl FnMut(usize, f32, Values)) -> Option<()> {
    let d = half(w)?;
    for (pos, c) in w[HALF..].as_chunks::<HALF_GROUP>().0.iter().enumerate() {
        emit(pos, d, c.map(|v| i32::from(v as i8)));
    }
    Some(())
}
#[inline(always)]
fn visit_affine<const HIGH: bool>(
    w: &[u8],
    mut emit: impl FnMut(usize, f32, Values, f32, i32),
) -> Option<()> {
    let (d, m) = (half(w)?, half(&w[HALF..])?);
    walk_affine::<HIGH>(w, |pos, v, s, c| {
        emit(
            pos,
            d,
            lanes::bytes(v).map(|a| i32::from(a) * i32::from(s)),
            m,
            i32::from(c),
        );
    });
    Some(())
}
#[inline(always)]
fn visit_signed_six(w: &[u8], mut emit: impl FnMut(usize, f32, Values)) -> Option<()> {
    let d = half(&w[w.len() - HALF..])?;
    walk_six(w, |pos, v, s| {
        emit(
            pos,
            d,
            lanes::bytes(v).map(|a| i32::from(a as i8) * i32::from(s)),
        )
    });
    Some(())
}
#[inline(always)]
fn visit_grid<const EXPLICIT: bool>(
    w: &[u8],
    mut emit: impl FnMut(usize, f32, Values),
) -> Option<()> {
    let d = half(w)?;
    walk_grid::<EXPLICIT>(w, |pos, v, factor| {
        let codes = v.as_flattened();
        emit(
            pos,
            d,
            core::array::from_fn(|i| i32::from(codes[i]) * i32::from(factor)),
        );
    });
    Some(())
}
include!("contractions.rs");
