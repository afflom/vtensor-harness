// One integer product per group sum and legal minimum. A contribution
// does not depend on the rest of the row, the scale, or the expert.
use super::{Group, FACTOR_MASK, LANES, SUMS};
const DOMAIN: usize = FACTOR_MASK as usize + 1;
const _: () =
    assert!(LANES * -(i8::MIN as i32) as usize * FACTOR_MASK as usize <= i32::MAX as usize);

pub struct Terms([[i32; DOMAIN]; SUMS]);
impl Terms {
    pub const COUNT: usize = SUMS * DOMAIN;
    pub const PER_ROW: usize = SUMS;

}
include!("../.local/system/support.rs");
impl Terms {
    pub fn new(group: &Group) -> Self {
        let sums = super::unpack(&group.2);
        Self(sums.map(|s| core::array::from_fn(|m| s as i32 * m as i32)))
    }
    #[inline(always)]
    pub fn evaluate(&self, minima: &[u8; SUMS]) -> i32 {
        let mut sum = 0;
        for (table, &m) in self.0.iter().zip(minima) {
            sum += table[usize::from(m & FACTOR_MASK)];
        }
        sum
    }
}

pub struct Bound<'a>(pub &'a Group, pub &'a Terms);
impl super::ResidueInput for Bound<'_> {
    type Header = [u8; SUMS];
    #[inline(always)]
    fn header(minima: [u8; SUMS]) -> Self::Header {
        minima
    }
    #[inline(always)]
    fn group(&self) -> &Group {
        self.0
    }
    #[inline(always)]
    fn minimum(&self, header: &Self::Header) -> i32 {
        self.1.evaluate(header)
    }
}
