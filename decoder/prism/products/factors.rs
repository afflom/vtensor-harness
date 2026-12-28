//! Integer access for affine reductions with two half groups per scale.
//! The caller emits the same floating-point updates for both realizations.
use super::*;

const HALVES: usize = GROUP / HALF_GROUP;
const _: () = {
    assert!(HALVES == 2 && HALF_GROUP == 2 * SUMS);
    // A lane receives four products before widening. Q5 is the largest
    // affine code. The minimum correction below widens *before* addition.
    let bound = (GROUP / SUMS) * (2 * LOW as usize + 1) * i8::MIN.unsigned_abs() as usize;
    assert!(bound <= i16::MAX as usize);
    assert!(bound * SUMS * SCALE_MASK as usize <= i32::MAX as usize);

    // A logical word shift can bring bits in from a neighboring byte.
    // The observation mask removes every such bit. The return shift
    // cannot carry above bit 7. Check the same laws for the signed planes.
    let byte = u8::BITS as usize;
    let bits = SCALE_BITS - NIBBLE;
    assert!(2 * NIBBLE == byte && SCALE_BITS <= byte);
    assert!(SUMS <= byte && NIBBLE + 1 <= byte);
    assert!((SUMS / 2) * bits <= byte);
};

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline(always)]
fn apply(s: &mut lanes::Totals, w: [lanes::Vector; HALVES], x: &[Codes], f: i16) {
    use core::arch::wasm32::*;
    let a = lanes::pair(w[0], lanes::load(&x[0]));
    let b = lanes::pair(w[1], lanes::load(&x[1]));
    let p = i16x8_add(a, b);
    let factor = i16x8_splat(f);
    s.0 = i32x4_add(s.0, i32x4_extmul_low_i16x8(p, factor));
    s.1 = i32x4_add(s.1, i32x4_extmul_high_i16x8(p, factor));
}
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
#[inline(always)]
fn apply(s: &mut lanes::Totals, w: [lanes::Vector; HALVES], x: &[Codes], f: i16) {
    for (lane, out) in s.iter_mut().enumerate() {
        let mut sum = 0_i16;
        for (weight, input) in w.iter().zip(x) {
            for i in (lane..HALF_GROUP).step_by(SUMS) {
                sum += i16::from(weight[i]) * i16::from(input[i] as i8);
            }
        }
        *out += i32::from(sum) * i32::from(f);
    }
}

#[inline(always)]
fn affine<const HIGH: bool>(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    let (d, codes, sums) = packet(x);
    let mut parts = lanes::zero();
    let mut first = None;
    let mut correction = 0;
    walk_affine::<HIGH>(w, |pos, v, s, m| {
        if pos % HALVES == 0 {
            first = Some(v);
        } else {
            let lo = pos - 1;
            apply(&mut parts, [first.take().unwrap(), v], &codes[lo..=pos], s);
            let sum = |i: usize| i32::from(i16::from_le_bytes(sums[i]));
            correction += i32::from(m) * (sum(lo) + sum(pos));
        }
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
pub(super) fn read_affine_four(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    affine::<false>(w, x)
}
#[inline(always)]
pub(super) fn read_affine_five(w: &[u8], x: &[u8; PACKET]) -> Option<(f32, f32, Parts, f32, i32)> {
    affine::<true>(w, x)
}
