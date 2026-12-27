//! Price the opportunity cost of keeping an anonymous projection alive.
//! The input is the sum of disjoint worker intervals off CPU on recurring
//! source jobs with major faults. It is not elapsed graph or disk time.
#[derive(Clone, Copy, Default)]
pub struct Exposure {
    wait: u128,
    references: u64,
}
impl Exposure {
    pub fn settle(wait: u128, references: u64) -> Self {
        Self { wait, references }
    }
    /// Allocate observed competing work over the actual byte-reference
    /// capacity. No invented time or consumer when evidence is absent.
    pub fn charge(self, bytes: usize, capacity: usize, distance: u64) -> Option<u128> {
        if self.references == 0 || capacity == 0 || distance == 0 || bytes > capacity {
            return None;
        }
        let budget = (capacity as u128).checked_mul(self.references.into())?;
        self.wait
            .checked_mul(bytes as u128)?
            .checked_mul(distance.into())?
            .checked_div(budget)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rent_is_conserved_across_equal_partitions() {
        let price = Exposure::settle(1440, 12);
        assert_eq!(price.charge(20, 60, 12), Some(480));
        assert_eq!(price.charge(40, 60, 12), Some(960));
        assert_eq!(price.charge(20, 60, 24), Some(960));
        assert_eq!(price.charge(20, 120, 24), Some(480));
        assert_eq!(price.charge(20, 10, 3), None);
        assert_eq!(price.charge(20, 60, 0), None);
        assert_eq!(Exposure::default().charge(20, 60, 1), None);
        assert_eq!(Exposure::settle(0, 12).charge(20, 60, 1), Some(0));
        assert_eq!(Exposure::settle(u128::MAX, 1).charge(20, 60, 1), None);
    }
}
