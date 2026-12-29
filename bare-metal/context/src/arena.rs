//! A Store pins the volume and digest table. A verified page is addressed
//! by its index within that volume, independent of its current RAM offset.
use super::{virt, PAGE};
use alloc::collections::BinaryHeap;
use alloc::{vec, vec::Vec};
use core::cmp::Reverse;

#[derive(Default, Clone, Copy, PartialEq, Eq)]
pub struct Epoch {
    pub request: usize,
    pub position: usize,
}

// Slot numbers grow towards lower addresses. The largest slot holds
// the first logical page in a physically contiguous run.
#[derive(Debug, PartialEq, Eq)]
pub struct Extent {
    pub slot: usize,
    pub count: usize,
}
pub struct Arena {
    ceiling: usize,
    slot: Vec<usize>,
    pages: Vec<usize>,
    demand: Vec<u64>,
    least: BinaryHeap<Reverse<(u64, usize)>>,
    epochs: Vec<Epoch>,
    observed: Vec<usize>,
    request: usize,
}
impl Arena {
    pub fn new(pages: usize, capacity: usize) -> Self {
        let capacity = pages.min(capacity);
        Self {
            ceiling: capacity,
            slot: vec![usize::MAX; pages],
            epochs: Vec::with_capacity(capacity),
            pages: Vec::with_capacity(capacity),
            demand: vec![0; pages],
            least: BinaryHeap::with_capacity(capacity),
            observed: vec![0; pages.div_ceil(usize::BITS as usize)],
            request: 0,
        }
    }
    pub fn visit(&mut self, index: usize, request: usize) -> bool {
        if self.request != request {
            self.observed.fill(0);
            self.request = request;
        }
        let bits = usize::BITS as usize;
        let field = &mut self.observed[index / bits];
        let mask = 1usize << (index % bits);
        let first = (*field & mask) == 0;
        *field |= mask;
        first
    }
    pub fn capacity(&self) -> usize {
        self.ceiling.min(virt::page_capacity(PAGE))
    }
    // The heap may reclaim the transient range too. The resident
    // ceiling never increases, so a reclaimed address cannot revive.
    pub fn workspace(&self) -> usize {
        virt::page_capacity(PAGE).saturating_sub(self.ceiling)
    }
    // Called only after reserve denied this miss. The repaired minimum
    // lower-bounds every resident score, even for lazy heap keys.
    pub fn transient(&mut self, index: usize, limit: usize, price: &Costs) -> Option<Extent> {
        let cap = self.capacity();
        let physical = virt::page_capacity(PAGE);
        if limit < 2 || physical < 2 || cap == 0 {
            return None;
        }
        let &Reverse((minimum, _)) = self.least.peek()?;
        let n = (index..index + limit)
            .take_while(|&i| self.slot[i] >= cap && self.demand[i] <= minimum)
            .count();
        let width = price.width(n, self.workspace(), physical);
        if width < 2 {
            return None;
        }
        self.ceiling = self.ceiling.min(physical - width);
        Some(Extent {
            slot: physical - 1,
            count: width,
        })
    }
    pub fn source(&mut self, index: usize, now: Epoch) -> Option<(usize, Epoch)> {
        let slot = self.slot[index];
        // Heap high-water only rises. A reclaimed upper slot is never live again.
        if slot >= self.capacity() {
            return None;
        }
        let previous = core::mem::replace(&mut self.epochs[slot], now);
        Some((slot, previous))
    }
    pub fn inventory_len(&self) -> usize {
        self.epochs.len().min(self.capacity())
    }

    // Charge exact consumer-byte intersections, independent of how the
    // transport divides a strip. Equal-size verified pages compete for RAM.
    pub fn demand(&mut self, mut offset: usize, mut size: usize, consumers: usize) {
        assert!(consumers > 0);
        while size != 0 {
            let page = offset / PAGE;
            let bytes = size.min(PAGE - offset % PAGE);
            let work = (bytes as u64).saturating_mul(consumers as u64);
            self.demand[page] = self.demand[page].saturating_add(work);
            offset += bytes;
            size -= bytes;
        }
    }

    // Scores only increase. A stale heap key lower-bounds its true score.
    // Repair the least entry until it is exact. This proves every remaining
    // live slot has at least that score. Never evict on equal demand.
    fn displace(&mut self, index: usize) -> Option<usize> {
        let cap = self.capacity();
        if cap == 0 {
            return None;
        }
        loop {
            let Reverse((old, slot)) = *self.least.peek()?;
            if slot >= cap {
                self.least.pop();
                continue;
            }
            let previous = self.pages[slot];
            let current = self.demand[previous];
            if current != old {
                assert!(old < current);
                *self.least.peek_mut().unwrap() = Reverse((current, slot));
                continue;
            }
            if current >= self.demand[index] {
                return None;
            }
            self.least.pop();
            self.slot[previous] = usize::MAX;
            self.pages[slot] = index;
            return Some(slot);
        }
    }
    pub fn hit(&self, index: usize, limit: usize) -> Option<Extent> {
        let slot = self.slot[index];
        if slot >= self.capacity() {
            return None;
        }
        let mut count = 1;
        while count < limit && count <= slot && self.slot[index + count] == slot - count {
            count += 1;
        }
        Some(Extent { slot, count })
    }

    // Never speculate beyond the requested range, read across a hit,
    // or displace a live slot for the sake of a larger transfer.
    pub fn reserve(&mut self, index: usize, limit: usize) -> Option<Extent> {
        let cap = self.capacity();
        assert!(limit > 0 && limit <= self.slot.len() - index && self.slot[index] >= cap);
        if self.pages.len() >= cap {
            return self.displace(index).map(|slot| Extent { slot, count: 1 });
        }
        let free = (cap - self.pages.len()).min(limit);
        let count = self.slot[index..index + free]
            .iter()
            .take_while(|&&s| s >= cap)
            .count();
        let slot = self.pages.len() + count - 1;
        self.pages.extend((index..index + count).rev());
        self.epochs.resize(slot + 1, Epoch::default());
        Some(Extent { slot, count })
    }

    // Only reached after the entire transfer passes every digest check.
    pub fn publish(&mut self, index: usize, extent: Extent, now: Epoch) {
        assert!(extent.slot < self.capacity());
        for j in 0..extent.count {
            let page = index + j;
            let slot = extent.slot - j;
            assert_eq!(self.pages[slot], page);
            self.epochs[slot] = now;
            self.slot[page] = slot;
            self.least.push(Reverse((self.demand[page], slot)));
        }
    }
}

// Price a verified extent. Issuing and checking one page cannot use the
// parallel verifier. Grouped samples measure the actual gain from both
// coalescing and parallel checks. Restoration costs one verified read.
#[derive(Default)]
pub struct Costs {
    singles: u64,
    single_ticks: u64,
    runs: u64,
    run_pages: u64,
    run_ticks: u64,
}
impl Costs {
    pub fn observe(&mut self, pages: usize, io: u64, verify: u64) {
        if pages == 1 {
            self.singles += 1;
            self.single_ticks += io + verify;
        } else {
            self.runs += 1;
            self.run_pages += pages as u64;
            self.run_ticks += io + verify;
        }
    }
    pub fn width(&self, n: usize, existing: usize, physical: usize) -> usize {
        let max = n.min(physical);
        let held = existing.min(max);
        if max <= 1 || held == max {
            return max;
        }
        let current = held.max(1);
        if self.singles == 0 || self.runs == 0 {
            return current;
        }
        let restore = (self.single_ticks / self.singles) as u128;
        // Saving per avoided request from replacing runs of single reads
        // by the measured groups. Use the observed single cost as a bound.
        let issue = ((restore * self.run_pages as u128).saturating_sub(self.run_ticks as u128)
            / (self.run_pages - self.runs) as u128)
            .min(restore);
        let mut winner = current;
        let mut best = issue * n.div_ceil(current) as u128;
        let mut width = current + 1;
        while width <= max {
            let displacement = (width - held) as u128 * restore;
            if displacement >= best {
                break;
            }
            let requests = n.div_ceil(width);
            let cost = displacement + issue * requests as u128;
            if cost < best {
                best = cost;
                winner = width;
            }
            // Only the first width at a given request count can win.
            if requests == 1 {
                break;
            }
            width = n.div_ceil(requests - 1);
        }
        winner
    }
}
