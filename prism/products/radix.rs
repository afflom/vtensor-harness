//! Exact signed products share a bin for each machine-word exponent range.
//! Carry is postponed until a full span of products has been accumulated.
//! The span follows from the extremal significand and the accumulator type.
use super::{Magnitude, FRAC, HIDDEN, SIGN, WORD, WORDS};
const MAX_FACTOR: i128 = ((HIDDEN as i128) << 1) - 1;
const MAX_SHIFTED: i128 = (MAX_FACTOR * MAX_FACTOR) << (WORD - 1);
// Allow for the retained low word and signed incoming carry at every pass.
const SPAN: usize = ((i128::MAX - u64::MAX as i128 - (1i128 << (WORD - 1))) / MAX_SHIFTED) as usize;
const _: () = assert!(SPAN > 0 && WORD == u64::BITS as usize);

#[derive(Clone, Copy, Default)]
pub struct Factor {
    coefficient: i32,
    exponent: u32,
}
impl Factor {
    #[inline(always)]
    pub fn new(x: f32) -> Option<Self> {
        if !x.is_finite() {
            return None;
        }
        let word = x.to_bits();
        let e = (word & !SIGN) >> FRAC;
        let m = ((word & (HIDDEN - 1)) | (u32::from(e != 0) << FRAC)) as i32;
        let sign = (word as i32) >> (u32::BITS - 1);
        Some(Self {
            coefficient: (m ^ sign) - sign,
            exponent: e.saturating_sub(1),
        })
    }
}

#[inline(always)]
pub fn reduce<T: Copy>(x: &[f32], y: &[T], factor: impl Fn(T) -> Option<Factor>) -> Option<f32> {
    if x.is_empty() || x.len() != y.len() {
        return None;
    }
    let mut bins = [0i128; WORDS];
    for (lhs, rhs) in x.chunks(SPAN).zip(y.chunks(SPAN)) {
        for (&a, &b) in lhs.iter().zip(rhs) {
            let a = Factor::new(a)?;
            let b = factor(b)?;
            let e = (a.exponent + b.exponent) as usize;
            let product = i64::from(a.coefficient) * i64::from(b.coefficient);
            bins[e / WORD] += i128::from(product) << (e % WORD);
        }
        // Each completed chunk represents the same signed integer modulo
        // 2^(WORD*WORDS). The highest limb retains the sign for all lengths.
        let mut carry = 0;
        for v in &mut bins {
            let total = *v + carry;
            *v = i128::from(total as u64);
            carry = total >> WORD;
        }
    }
    let negative = (bins[WORDS - 1] as i64) < 0;
    let mut pos: Magnitude = bins.map(|v| v as u64);
    if negative {
        let mut carry = true;
        for v in &mut pos {
            (*v, carry) = (!*v).overflowing_add(u64::from(carry));
        }
    }
    let sign = if negative { SIGN } else { 0 };
    super::round(pos, sign)
}
