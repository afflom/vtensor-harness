//! Direct AArch64 contractions. Integer reassociation is restricted to a
//! block (and to each ordered residue for K). Float order matches the SDK.
use core::arch::{aarch64::*, asm};
use prism_products::dispatch::{Q4_K, Q5_K, Q6_K};
use prism_products::{layout::*, Encoding, Grid, LANES, PARTS, Q8_BYTES, Q8_WIDTH, SUMS};

const V: usize = size_of::<int8x16_t>();
const H: usize = size_of::<int16x8_t>() / size_of::<i16>();
const _: () = {
    assert!(cfg!(target_feature = "dotprod") && cfg!(target_endian = "little"));
    assert!(Q8_WIDTH == 2 * V && GROUP_SIZE == 2 * V && H == SUMS);
    assert!(LANES == GROUP_SIZE * SUMS && PARTS * V == LANES && VECTOR * VECTOR == V);
};
type Lane = int8x16_t;
#[inline(always)]
fn negate(values: &[u8], masks: &[u8]) -> Lane {
    unsafe {
        let mask = bytes(masks);
        vreinterpretq_s8_u8(vsubq_u8(veorq_u8(bytes(values), mask), mask))
    }
}
#[path = "dual.rs"]
mod dual;
const CORRECTION_PRODUCTS: usize = dual::PAIRS;
use dual::{correction, dual, pack_minima, unpack, Dual, Minima};
pub type Packet = (f32, [i8; Q8_WIDTH]);

// SDOT is part of this board's CPU contract. The stdarch wrapper is
// unstable on the pinned toolchain, so use the architectural instruction.
#[inline(always)]
unsafe fn dot(mut sum: int32x4_t, w: int8x16_t, x: int8x16_t) -> int32x4_t {
    asm!("sdot {s:v}.4s, {w:v}.16b, {x:v}.16b",s=inout(vreg)sum,w=in(vreg)w,x=in(vreg)x,options(pure,nomem,nostack));
    sum
}
#[inline(always)]
fn load(x: &[i8]) -> int8x16_t {
    assert!(x.len() >= V);
    unsafe { vld1q_s8(x.as_ptr()) }
}
#[inline(always)]
fn bytes(x: &[u8]) -> uint8x16_t {
    assert!(x.len() >= V);
    unsafe { vld1q_u8(x.as_ptr()) }
}
#[inline(always)]
unsafe fn nibble(w: uint8x16_t, upper: bool) -> uint8x16_t {
    if upper {
        vshrq_n_u8::<{ NIB as i32 }>(w)
    } else {
        vandq_u8(w, vdupq_n_u8(MASK))
    }
}

type Pair = [int8x16_t; 2];
#[inline(always)]
fn pair(w: &[u8]) -> Pair {
    unsafe {
        [
            vreinterpretq_s8_u8(bytes(w)),
            vreinterpretq_s8_u8(bytes(&w[V..])),
        ]
    }
}
#[inline(always)]
fn accumulate(sum: int32x4_t, weight: Lane, x: &[i8]) -> int32x4_t {
    unsafe { dot(sum, weight, load(x)) }
}
#[inline(always)]
fn partial_zero() -> int32x4_t {
    unsafe { vdupq_n_s32(0) }
}
#[inline(always)]
fn partial_scale(x: int32x4_t, m: i32) -> int32x4_t {
    unsafe { vmulq_n_s32(x, m) }
}
#[inline(always)]
fn partial_add(x: int32x4_t, y: int32x4_t) -> int32x4_t {
    unsafe { vaddq_s32(x, y) }
}
#[inline(always)]
fn horizontal(x: int32x4_t) -> i32 {
    unsafe { vaddvq_s32(x) }
}
#[inline(always)]
fn plane<const BITS: usize, const PLACE: usize>(source: &[u8], shift: usize) -> Lane {
    assert!(BITS > 0 && BITS + PLACE <= u8::BITS as usize && BITS + shift <= u8::BITS as usize);
    unsafe {
        let input = bytes(source);
        if BITS == 1 {
            let set = vtstq_u8(input, vdupq_n_u8(1 << shift));
            return vreinterpretq_s8_u8(vandq_u8(set, vdupq_n_u8(1 << PLACE)));
        }
        let value = if BITS == NIB && shift.is_multiple_of(NIB) {
            nibble(input, shift != 0)
        } else {
            let v = vshlq_u8(input, vdupq_n_s8(-(shift as i8)));
            vandq_u8(v, vdupq_n_u8(((1u16 << BITS) - 1) as u8))
        };
        vreinterpretq_s8_u8(vshlq_u8(value, vdupq_n_s8(PLACE as i8)))
    }
}
#[inline(always)]
fn union(a: Lane, b: Lane) -> Lane {
    unsafe { vorrq_s8(a, b) }
}
#[inline(always)]
fn translate(v: Lane, bias: u8) -> Lane {
    unsafe { vsubq_s8(v, vdupq_n_s8(bias as i8)) }
}

// Instruction effects for one widening pair and one scaled accumulation.
// The admitted reduction proves signed ranges before these are selected.
type Wide = (int32x4_t, int32x4_t);
#[inline(always)]
fn residue_zero() -> Wide {
    unsafe { (vdupq_n_s32(0), vdupq_n_s32(0)) }
}
#[inline(always)]
fn residue_pair(a: Lane, x: &[i8]) -> int16x8_t {
    let b = load(x);
    unsafe { vmlal_high_s8(vmull_s8(vget_low_s8(a), vget_low_s8(b)), a, b) }
}
#[inline(always)]
fn residue_join(a: int16x8_t, b: int16x8_t) -> int16x8_t {
    unsafe { vaddq_s16(a, b) }
}
#[inline(always)]
fn residue_mac(acc: &mut Wide, x: int16x8_t, s: i16) {
    unsafe {
        acc.0 = vmlal_n_s16(acc.0, vget_low_s16(x), s);
        acc.1 = vmlal_high_n_s16(acc.1, x, s);
    }
}
#[inline(always)]
fn residue_finish((lo, hi): Wide) -> [i32; SUMS] {
    let mut partial = [0i32; SUMS];
    unsafe {
        vst1q_s32(partial.as_mut_ptr(), lo);
        vst1q_s32(partial.as_mut_ptr().add(H / 2), hi);
    }
    partial
}
include!("coefficients.rs");
