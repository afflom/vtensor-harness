//! The unprepared alternatives have measurable costs independently of
//! whether the provider has any justification to construct a ranked leaf.
use super::{Choice, History, Quote};

impl Quote {
    pub fn encoded(self) -> Option<Choice> {
        Some(if self.indexed.mean()? < self.direct.mean()? {
            Choice::Indexed
        } else {
            Choice::Direct
        })
    }
}

impl History {
    // No carrier is eligible until there has been a distinct visit within
    // the actual capacity horizon. Zero and reversed distances are invalid.
    pub fn returns(&self, now: u64, capacity: u64) -> bool {
        self.last.is_some_and(|t| now > t && now - t <= capacity)
    }
    pub fn visit(&mut self, now: u64) -> Option<()> {
        if let Some(last) = self.last {
            self.interval = Some(core::num::NonZeroU64::new(now.checked_sub(last)?)?);
        }
        self.last = Some(now);
        Some(())
    }
}
