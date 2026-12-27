//! One observation per recurring encoded extent after all disjoint row jobs
//! have joined. Stores the hint CPU interval plus measured fault exposure.
//! A measured zero and a missing sample have different meanings.
#[derive(Default, Clone, Copy)]
pub struct Service {
    total: u128,
    returns: u64,
}
impl Service {
    pub fn record(&mut self, cost: u64) -> Option<()> {
        self.total = self.total.checked_add(u128::from(cost))?;
        self.returns = self.returns.checked_add(1)?;
        Some(())
    }
    pub fn price(&self) -> Option<u64> {
        u64::try_from(self.total.checked_div(self.returns.into())?).ok()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn price_uses_all_returns_including_hot_sources() {
        let mut s = Service::default();
        assert_eq!(s.price(), None);
        s.record(0).unwrap();
        assert_eq!(s.price(), Some(0));
        s.record(u64::MAX).unwrap();
        s.record(u64::MAX).unwrap();
        assert_eq!(s.price(), Some((u64::MAX / 3) * 2));
        let closed = core::mem::take(&mut s);
        assert!(closed.price().is_some());
        assert_eq!(s.price(), None);
    }
}
