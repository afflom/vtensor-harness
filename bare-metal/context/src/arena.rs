//! A Store pins the volume and digest table. A verified page is addressed
//! by its index within that volume, independent of its current RAM offset.
use super::{virt, PAGE};
use alloc::collections::{BTreeMap, BinaryHeap};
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
// Logical pages of a confirmed demand and their position in a packed
// physical lease. The offset has no effect on numerical addressing.
#[cfg(any(test, target_os = "none"))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Span {
    pub first: usize,
    pub count: usize,
    pub offset: usize,
}
#[cfg(any(test, target_os = "none"))]
impl Span {
    pub fn leased(parts: &[Self], run: &Extent, index: usize, limit: usize) -> Option<Extent> {
        let i = parts.partition_point(|p| p.first + p.count <= index);
        let p = parts.get(i)?;
        let within = index.checked_sub(p.first)?;
        let slot = run.slot - (p.offset + within);
        if slot >= virt::page_capacity(PAGE) {
            return None;
        }
        Some(Extent {
            slot,
            count: limit.min(p.count - within),
        })
    }
    pub fn end(self) -> usize {
        self.offset + self.count
    }
}
// A block of page addresses enters the frontier exactly once when
// its first bit is set. Empty requests do no work proportional to volume.
struct Touched {
    words: Vec<usize>,
    changed: Vec<usize>,
}
impl Touched {
    fn new(pages: usize) -> Self {
        Self {
            words: vec![0; pages.div_ceil(usize::BITS as usize)],
            changed: Vec::new(),
        }
    }
    #[cfg(any(test, target_os = "linux"))]
    fn mark(&mut self, page: usize) -> bool {
        let bits = usize::BITS as usize;
        let i = page / bits;
        let mask = 1usize << (page % bits);
        let word = &mut self.words[i];
        if *word == 0 {
            self.changed.push(i);
        }
        let fresh = *word & mask == 0;
        *word |= mask;
        fresh
    }
    // Set a range by machine word. Return only its previously unseen pages.
    #[cfg(any(test, target_os = "none"))]
    fn cover(&mut self, first: usize, end: usize) -> usize {
        let bits = usize::BITS as usize;
        let mut fresh = 0;
        for i in first / bits..end.div_ceil(bits) {
            let start = i * bits;
            let low = first.saturating_sub(start);
            let high = (end - start).min(bits);
            let mask = (usize::MAX << low) & (usize::MAX >> (bits - high));
            let word = &mut self.words[i];
            if *word == 0 {
                self.changed.push(i);
            }
            fresh += (mask & !*word).count_ones() as usize;
            *word |= mask;
        }
        fresh
    }
    fn drain(&mut self, mut consume: impl FnMut(usize, usize)) {
        for i in self.changed.drain(..) {
            consume(i, core::mem::take(&mut self.words[i]));
        }
    }
}

pub struct Arena {
    limit: usize,
    ceiling: usize,
    shared: usize,
    slot: Vec<usize>,
    pages: Vec<usize>,
    demand: Vec<u64>,
    least: BinaryHeap<Reverse<(u64, usize)>>,
    epochs: Vec<Epoch>,
    observed: Touched,
    pending: Touched,
    schedules: usize,
    spans: BTreeMap<usize, usize>,
    range: core::ops::Range<usize>,
    borrowed: Option<(usize, Extent, Epoch)>,
    request: usize,
}
impl Arena {
    pub fn new(pages: usize, capacity: usize) -> Self {
        let capacity = pages.min(capacity);
        Self {
            limit: capacity,
            ceiling: capacity,
            shared: 0,
            slot: vec![usize::MAX; pages],
            epochs: Vec::with_capacity(capacity),
            pages: Vec::with_capacity(capacity),
            demand: vec![0; pages],
            least: BinaryHeap::with_capacity(capacity),
            observed: Touched::new(pages),
            pending: Touched::new(pages),
            schedules: 0,
            borrowed: None,
            spans: BTreeMap::new(),
            range: 0..0,
            request: 0,
        }
    }
    // The linked domain is already disjoint and ranked. Bind only its
    // intersection with the free grant. A slot has no readable owner
    // until publish confirms every page in this extent.
    #[cfg(any(test, target_os = "linux"))]
    pub fn assign(&mut self, first: usize, pages: usize) -> Option<Extent> {
        assert_eq!(self.shared, self.pages.len());
        assert!(pages > 0 && pages <= self.slot.len() - first);
        let count = pages.min(self.capacity().saturating_sub(self.shared));
        if count == 0 {
            return None;
        }
        let end = self.shared + count;
        for (slot, rank) in self.slot[first..first + count]
            .iter_mut()
            .zip((self.shared..end).rev())
        {
            assert_eq!(*slot, usize::MAX, "overlapping grants");
            *slot = rank;
        }
        self.shared = end;
        self.pages.resize(end, usize::MAX);
        self.epochs.resize(end, Epoch::default());
        Some(Extent {
            slot: end - 1,
            count,
        })
    }
    fn present(&self, slot: usize, index: usize) -> bool {
        slot < self.capacity() && self.pages[slot] == index
    }
    #[cfg(any(test, target_os = "none"))]
    pub fn free_pages(&self) -> usize {
        self.capacity().saturating_sub(self.pages.len())
    }
    pub fn discretionary(&self) -> usize {
        self.capacity().saturating_sub(self.shared) * PAGE
    }
    pub fn shared_slot(&self, slot: usize) -> bool {
        slot < self.shared
    }
    pub fn shared_len(&self) -> usize {
        self.pages[..self.shared.min(self.capacity())]
            .iter()
            .filter(|&&page| page != usize::MAX)
            .count()
    }
    fn observe_request(&mut self, request: usize) {
        if self.request != request {
            self.observed.drain(|_, _| {});
            self.request = request;
        }
    }
    #[cfg(any(test, target_os = "none"))]
    pub fn mapped(&mut self, first: usize, end: usize, request: usize) -> usize {
        assert!(first < end && end <= self.slot.len());
        self.observe_request(request);
        self.observed.cover(first, end)
    }
    // The guest has a separate ROM directory. Every page in a raw
    // extent contributes demand, regardless of its current physical slot.
    #[cfg(any(test, target_os = "none"))]
    pub fn visit_raw(&mut self, first: usize, end: usize, request: usize) -> usize {
        assert_eq!(self.shared, 0);
        let fresh = self.mapped(first, end, request);
        self.pending.cover(first, end);
        fresh
    }
    #[cfg(any(test, target_os = "linux"))]
    pub fn visit(&mut self, index: usize, request: usize) -> bool {
        self.observe_request(request);
        // Demand is one avoided load per page, even when projections or
        // multiple activations intersect the same page. Keep all contenders
        // on the same observation horizon until the frontier is complete.
        if self.slot[index] >= self.shared {
            self.pending.mark(index);
        }
        self.observed.mark(index)
    }
    #[cfg(test)]
    pub fn dirty_words(&self) -> (usize, usize) {
        (self.observed.changed.len(), self.pending.changed.len())
    }
    pub fn settle(&mut self) {
        self.spans.clear();
        self.schedules = 0;
        self.range = 0..0;
        self.pending.drain(|i, mut mask| {
            while mask != 0 {
                let page = i * usize::BITS as usize + mask.trailing_zeros() as usize;
                self.demand[page] = self.demand[page].saturating_add(1);
                mask &= mask - 1;
            }
        });
    }
    pub fn capacity(&self) -> usize {
        self.ceiling.min(virt::page_capacity(PAGE))
    }
    // Run while the old, smaller capacity is still visible, after all
    // leases have ended. The shared directory preserves its address plan,
    // but every overwritten page requires a new verification. Remove stale
    // routed heap keys before a slot number can name a new operand.
    pub fn revoke_tail(&mut self) {
        let keep = self.capacity();
        self.borrowed = None;
        if keep < self.pages.len() {
            for &page in &self.pages[keep.max(self.shared)..] {
                self.slot[page] = usize::MAX;
            }
            if keep < self.shared {
                self.pages[keep..self.shared].fill(usize::MAX);
            }
            self.pages.truncate(keep.max(self.shared));
            self.epochs.truncate(self.pages.len());
            self.least.retain(|&Reverse((_, slot))| slot < keep);
        }
        self.ceiling = self.limit;
    }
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
        // When every slot is shared there is no routed candidate.
        // The transient lease can still trade capacity for fewer transfers.
        let minimum = self
            .least
            .peek()
            .map_or(u64::MAX, |&Reverse((cost, _))| cost);
        let n = (index..index + limit)
            .take_while(|&i| self.slot[i] >= cap && self.demand[i] <= minimum)
            .count();
        // A persistent workspace is paid for once across equal demands.
        // Do not count the remaining fragments of a split run as new work.
        if n < 2 {
            return None;
        }
        let uses = if self.range.contains(&index) {
            1
        } else {
            self.range = index..index + n;
            let seen = self.spans.entry(n).or_default();
            *seen += 1;
            *seen
        };
        // Recording a new shape can advance the shared heap.
        let physical = virt::page_capacity(PAGE);
        let width = price.width(n, self.workspace(), physical, uses);
        if width < 2 {
            return None;
        }
        self.borrowed = None;
        self.ceiling = self.ceiling.min(physical - width);
        Some(Extent {
            slot: physical - 1,
            count: width,
        })
    }
    // The verified temporary span remains readable until a new DMA
    // takes its place or the heap consumes its physical slots. No raw
    // pointer survives a lease. Only return a still-owned subrange.
    pub fn retain(&mut self, index: usize, run: Extent, epoch: Epoch) {
        assert!(run.count > 0 && run.slot + 1 - run.count >= self.capacity());
        assert!(run.slot < virt::page_capacity(PAGE));
        self.borrowed = Some((index, run, epoch));
    }
    pub fn borrow(&self, index: usize, limit: usize) -> Option<(Extent, Epoch)> {
        let (first, run, epoch) = self.borrowed.as_ref()?;
        let offset = index.checked_sub(*first)?;
        if offset >= run.count {
            return None;
        }
        let slot = run.slot - offset;
        if slot >= virt::page_capacity(PAGE) {
            return None;
        }
        Some((
            Extent {
                slot,
                count: limit.min(run.count - offset),
            },
            *epoch,
        ))
    }
    #[cfg(test)]
    pub fn source(&mut self, index: usize, now: Epoch) -> Option<(usize, Epoch)> {
        let slot = self.slot[index];
        // Any released slot is revoked before it can become visible again.
        if !self.present(slot, index) {
            return None;
        }
        let previous = core::mem::replace(&mut self.epochs[slot], now);
        Some((slot, previous))
    }
    pub fn inventory_len(&self) -> usize {
        self.shared_len()
            + self
                .pages
                .len()
                .min(self.capacity())
                .saturating_sub(self.shared)
    }

    // Test arbitrary monotone cost increases independently of observation.
    #[cfg(test)]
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
        if !self.present(slot, index) {
            return None;
        }
        let mut count = 1;
        while count < limit
            && count <= slot
            && self.slot[index + count] == slot - count
            && self.pages[slot - count] == index + count
        {
            count += 1;
        }
        Some(Extent { slot, count })
    }

    // A contiguous hit proves ownership for every descending slot. Its
    // highest slot is the only heap boundary check required. Borrow the
    // epoch slice in place instead of resolving every page again.
    pub fn claim(&mut self, index: usize, limit: usize) -> Option<(Extent, &mut [Epoch])> {
        let run = self.hit(index, limit)?;
        let end = run.slot + 1;
        let epochs = &mut self.epochs[end - run.count..end];
        Some((run, epochs))
    }

    // Accept ordered, possibly overlapping logical ranges. Never expand
    // a gap, reread a live identity, or cross the device's descriptor limit.
    #[cfg(any(test, target_os = "none"))]
    pub fn gaps(
        &self,
        out: &mut Vec<Span>,
        first: usize,
        end: usize,
        staged: Option<usize>,
        maximum: usize,
    ) -> usize {
        let mut protected = 0;
        assert!(first <= end && end <= self.slot.len() && maximum > 0);
        let mut at = first.max(out.last().map_or(0, |s| s.first + s.count));
        while at < end {
            if let Some(hit) = self.hit(at, end - at) {
                protected = protected.max(hit.slot + 1);
                at += hit.count;
            } else if let Some((lease, _)) = self.borrow(at, end - at) {
                protected = protected.max(lease.slot + 1);
                at += lease.count;
            } else if staged == Some(at) {
                at += 1;
            } else {
                if let Some(last) = out.last_mut() {
                    if last.first + last.count == at && last.count < maximum {
                        last.count += 1;
                        at += 1;
                        continue;
                    }
                }
                out.push(Span {
                    first: at,
                    count: 1,
                    offset: out.last().map_or(0, |s| s.end()),
                });
                at += 1;
            }
        }
        protected
    }

    // When the resident directory is full, quote the same measured
    // displacement price as a single contiguous lease. Only complete
    // requests count. Existing rights and live numerical workspace win.
    #[cfg(any(test, target_os = "none"))]
    pub fn schedule(
        &mut self,
        parts: &[Span],
        workspace: usize,
        protected: usize,
        price: &Costs,
    ) -> Option<(Extent, usize, bool)> {
        if parts.len() < 2 {
            return None;
        }
        let reserve = workspace.div_ceil(PAGE);
        let free = self.free_pages().saturating_sub(reserve);
        let n = parts.partition_point(|s| s.end() <= free);
        if n > 1 {
            return Some((self.reserve_group(&parts[..n], workspace).unwrap(), n, true));
        }
        let physical = virt::page_capacity(PAGE).saturating_sub(reserve);
        if physical <= protected {
            return None;
        }
        let minimum = self
            .least
            .peek()
            .map_or(u64::MAX, |&Reverse((cost, _))| cost);
        // A candidate entitled to compete for a durable slot must go
        // through ordinary placement. Do not bury it in a temporary run.
        let eligible = parts
            .iter()
            .take_while(|s| {
                self.demand[s.first..s.first + s.count]
                    .iter()
                    .all(|&d| d <= minimum)
            })
            .count();
        if eligible < 2 {
            return None;
        }
        self.schedules += 1;
        let width = price.width(
            parts[eligible - 1].end(),
            physical.saturating_sub(self.capacity()),
            physical - protected,
            self.schedules,
        );
        let n = parts[..eligible].partition_point(|s| s.end() <= width);
        if n < 2 {
            return None;
        }
        let count = parts[n - 1].end();
        self.borrowed = None;
        self.ceiling = self.ceiling.min(physical - count);
        Some((
            Extent {
                slot: physical - 1,
                count,
            },
            n,
            false,
        ))
    }

    // Take only free slots beyond the numerical workspace. In-flight
    // pages have no directory entry. Consumption of a verified prefix may
    // precede demand placement of the suffix on a constrained provider.
    #[cfg(any(test, target_os = "none"))]
    pub fn reserve_group(&mut self, spans: &[Span], workspace: usize) -> Option<Extent> {
        let pages = spans.last()?.end();
        let available = self.capacity().saturating_sub(self.pages.len());
        if pages > available.saturating_sub(workspace.div_ceil(PAGE)) {
            return None;
        }
        let slot = self.pages.len() + pages - 1;
        for part in spans.iter().rev() {
            let run = self
                .reserve(part.first, part.count)
                .expect("lost free lease");
            assert_eq!((run.slot, run.count), (slot - part.offset, part.count));
        }
        Some(Extent { slot, count: pages })
    }

    #[cfg(any(test, target_os = "none"))]
    pub fn publish_group(&mut self, lease: Extent, parts: &[Span], epoch: Epoch) {
        assert_eq!(parts.last().unwrap().end(), lease.count);
        for part in parts {
            self.publish(
                part.first,
                Extent {
                    slot: lease.slot - part.offset,
                    count: part.count,
                },
                epoch,
            );
        }
    }

    // Never speculate beyond the requested range, read across a hit,
    // or displace a live slot for the sake of a larger transfer.
    pub fn reserve(&mut self, index: usize, limit: usize) -> Option<Extent> {
        let cap = self.capacity();
        assert!(limit > 0 && limit <= self.slot.len() - index);
        let slot = self.slot[index];
        if slot < cap {
            assert!(slot < self.shared && self.pages[slot] == usize::MAX);
            let mut count = 1;
            while count < limit
                && count <= slot
                && self.slot[index + count] == slot - count
                && self.pages[slot - count] == usize::MAX
            {
                count += 1;
            }
            return Some(Extent { slot, count });
        }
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
            self.epochs[slot] = now;
            if slot < self.shared {
                assert_eq!(self.slot[page], slot);
                assert_eq!(self.pages[slot], usize::MAX);
                self.pages[slot] = page;
                continue;
            }
            assert_eq!(self.pages[slot], page);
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
    single_ticks: u128,
    runs: u64,
    run_pages: u64,
    run_ticks: u128,
}
include!("../.local/system/costs.rs");
impl Costs {
    pub fn evidence(&self) -> (u64, u128, u64, u64, u128) {
        (
            self.singles,
            self.single_ticks,
            self.runs,
            self.run_pages,
            self.run_ticks,
        )
    }
    // Measured cost to restore the same amount of verified storage.
    pub fn worth(&self, bytes: usize, ticks: u64) -> bool {
        retain_value(
            ticks as u128,
            self.singles as u128 + self.run_pages as u128,
            PAGE as u128,
            bytes as u128,
            self.single_ticks + self.run_ticks,
        )
    }
    pub fn observe(&mut self, pages: usize, io: u64, verify: u64) {
        if pages == 1 {
            self.singles += 1;
            self.single_ticks += duration(io, verify);
        } else {
            self.runs += 1;
            self.run_pages += pages as u64;
            self.run_ticks += duration(io, verify);
        }
    }
    pub fn width(&self, n: usize, existing: usize, physical: usize, uses: usize) -> usize {
        let max = n.min(physical);
        let held = existing.min(max);
        if max <= 1 || held == max {
            return max;
        }
        let current = held.max(1);
        let Some((restore, saving)) = prices(
            self.singles as u128,
            self.single_ticks,
            self.runs as u128,
            self.run_pages as u128,
            self.run_ticks,
        ) else {
            return current;
        };
        let issue = saving
            .checked_mul(uses as u128)
            .expect("issue exceeds domain");
        let mut winner = current;
        let mut best = transfer_cost(0, restore, issue, n.div_ceil(current) as u128);
        let mut width = current + 1;
        while width <= max {
            let displaced = (width - held) as u128;
            let displacement = transfer_cost(displaced, restore, issue, 0);
            if displacement >= best {
                break;
            }
            let requests = n.div_ceil(width);
            let cost = transfer_cost(displaced, restore, issue, requests as u128);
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

// An extent is an ownership boundary. Only the physical descriptor limit
// may require more than one transfer. Balance the minimum number of reads
// so that workers can check complete pages while the device is active.
pub struct Delivery {
    remaining: usize,
    reads: usize,
}
impl Delivery {
    pub fn new(pages: usize, max_bytes: usize) -> Self {
        assert!(pages != 0 && max_bytes >= PAGE);
        Self {
            remaining: pages,
            reads: pages.div_ceil(max_bytes / PAGE),
        }
    }
}
impl Iterator for Delivery {
    type Item = usize;
    fn next(&mut self) -> Option<usize> {
        if self.reads == 0 {
            return None;
        }
        let count = self.remaining.div_ceil(self.reads);
        self.remaining -= count;
        self.reads -= 1;
        Some(count)
    }
    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.reads, Some(self.reads))
    }
}
impl ExactSizeIterator for Delivery {}
