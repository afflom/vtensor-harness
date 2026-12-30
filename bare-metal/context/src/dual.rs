//! Exact affine correction. Pack sums from the two halves of the header
//! in opposite order to their minima. The middle digit of their polynomial
//! product is the required dot product. The low digit may be negative.
use super::{FACTOR_MASK, GROUP_SIZE, SUMS};
pub(super) const PAIRS: usize = SUMS / 2;
const LIMIT: u64 =
    GROUP_SIZE as u64 * (-(i8::MIN as i64)) as u64 * SUMS as u64 * FACTOR_MASK as u64;
const SHIFT: u32 = LIMIT.ilog2() + 2;
const HALF: u64 = 1 << (SHIFT - 1);
const _: () = {
    assert!(SUMS == PAIRS * 2);
    assert!(LIMIT < HALF && 2 * SHIFT <= u64::BITS && SHIFT <= i32::BITS);
};
pub type Dual = [u64; PAIRS];
pub type Minima = [u32; PAIRS];
const _: () = assert!(SHIFT + (u8::BITS - FACTOR_MASK.leading_zeros()) <= u32::BITS);
#[inline(always)]
pub fn pack_minima(m: [u8; SUMS]) -> Minima {
    core::array::from_fn(|i| (u32::from(m[i]) << SHIFT) | u32::from(m[i + PAIRS]))
}

pub fn dual(sums: [i16; SUMS]) -> Dual {
    core::array::from_fn(|i| ((sums[i + PAIRS] as u64) << SHIFT).wrapping_add(sums[i] as u64))
}

#[inline(always)]
pub fn correction(minima: &Minima, sums: &Dual) -> i32 {
    // Only bits below 2*SHIFT are observable. Round off the unrelated
    // low digit before sign extending the middle digit. Its magnitude
    // and that of the desired result are both strictly below HALF.
    let mut acc = HALF;
    for i in 0..PAIRS {
        let m = u64::from(minima[i]);
        acc = acc.wrapping_add(m.wrapping_mul(sums[i]));
    }
    (acc << (u64::BITS - 2 * SHIFT))
        .cast_signed()
        .wrapping_shr(u64::BITS - SHIFT) as i32
}

// Recover both signed digits from the same packet. A negative low
// digit borrows one unit of the high digit, restored by the bias.
pub fn unpack(sums: &Dual) -> [i16; SUMS] {
    core::array::from_fn(|i| {
        if i < PAIRS {
            sums[i] as i16
        } else {
            (sums[i - PAIRS].wrapping_add(HALF) >> SHIFT) as i16
        }
    })
}
