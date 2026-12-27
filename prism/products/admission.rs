//! Prices refer to a complete grouped projection, including every row and
//! every selected input. A sample sums disjoint worker intervals. Neither
//! route position nor the age of the process is a cost.
use super::product::{Choice, Demand, Economics, Savings};

#[derive(Clone, Copy, Default)]
struct Observations {
    total: u128,
    count: u64,
}
impl Observations {
    fn add(&mut self, elapsed: u128) -> Option<()> {
        self.total = self.total.checked_add(elapsed)?;
        self.count = self.count.checked_add(1)?;
        Some(())
    }
    fn mean(self) -> Option<u128> {
        self.total.checked_div(self.count.into())
    }
}
#[derive(Clone, Copy, Default)]
pub struct Quote {
    direct: Observations,
    indexed: Observations,
    fused: Observations,
    prepared: Observations,
}
impl Quote {
    pub fn observe(&mut self, mode: Choice, elapsed: u128) -> Option<()> {
        match mode {
            Choice::Direct => &mut self.direct,
            Choice::Indexed => &mut self.indexed,
            Choice::Prepare => &mut self.fused,
            Choice::Borrow => &mut self.prepared,
        }
        .add(elapsed)
    }
    pub fn prices(self) -> Option<Economics> {
        let prepared = self.prepared.mean()?;
        Some(Economics {
            direct: self.direct.mean()?,
            indexed: self.indexed.mean()?,
            prepared,
            construction: self.fused.mean()?.saturating_sub(prepared),
        })
    }
}

/// Opportunity cost of displacing a resident representation. Observe
/// recurrence even during nonresident intervals. No predicted consumer is
/// manufactured for a newly encountered coordinate.
#[derive(Clone, Copy, Default)]
pub struct History {
    last: Option<u64>,
    interval: Option<core::num::NonZeroU64>,
    savings: Savings,
}
impl History {
    pub fn select(
        &mut self,
        price: Economics,
        resident: bool,
        now: u64,
        capacity: u64,
    ) -> Option<Choice> {
        if let Some(at) = self.last {
            self.interval = core::num::NonZeroU64::new(now.checked_sub(at)?);
        }
        self.last = Some(now);
        let choice = self.savings.resolve(price, 0, resident, now, capacity)?;
        // Publishing computes the same indexed fold plus additional stores.
        // Current work cannot justify retaining those stores for an unknown
        // consumer. Only carry evidence across a viable reuse interval.
        if choice == Choice::Prepare && !self.interval.is_some_and(|d| d.get() <= capacity) {
            return Some(if price.indexed < price.direct {
                Choice::Indexed
            } else {
                Choice::Direct
            });
        }
        Some(choice)
    }
    // A published coordinate has spent its credit even if retired before
    // another consumer arrives. Retain the interval independently.
    pub fn published(&mut self) {
        self.savings = Savings::default();
    }
    pub fn demand(&self, now: u64, preparation: u64, transport: u64) -> Demand {
        Demand {
            preparation,
            transport,
            interval: self.interval,
            last: now,
            next: None,
        }
    }
    pub fn displaces(&self, candidate: Demand, victim: Demand) -> Option<bool> {
        if self.interval.is_none() || victim.next.is_some() {
            return Some(false);
        }
        Some(candidate.compare(victim, candidate.last)?.is_gt())
    }
}
