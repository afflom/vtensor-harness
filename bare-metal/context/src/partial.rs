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

    // Compare integer products within one block. The board's packed dual
    // produces two terms per multiplication. Memory has its own admission.
    pub fn admit(
        mut rows: impl ExactSizeIterator<Item = usize>,
        blocks: usize,
        users: usize,
        available: usize,
    ) -> bool {
        if rows.len() <= 1 || blocks == 0 || users == 0 {
            return false;
        }
        let Some(direct) = rows
            .try_fold(0usize, usize::checked_add)
            .and_then(|n| n.checked_mul(super::CORRECTION_PRODUCTS))
        else {
            return false;
        };
        if direct <= Self::COUNT {
            return false;
        }
        let charge = |n: usize, width: usize| n.checked_mul(width)?.checked_next_power_of_two();
        let footprint = || {
            let terms = charge(blocks, size_of::<Self>())?;
            let links = charge(blocks, size_of::<Bound>())?;
            terms
                .checked_add(links)?
                .checked_mul(users)?
                .checked_add(charge(users, size_of::<alloc::vec::Vec<Bound>>())?)?
                .checked_add(charge(users, size_of::<&[Bound]>())?)
        };
        footprint().is_some_and(|bytes| bytes <= available)
    }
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
