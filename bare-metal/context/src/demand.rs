//! A work item has one owner and any number of ordered uses. No hashing,
//! approximate equality or pointer identity is involved in the partition.
use alloc::{collections::BTreeMap, vec::Vec};
use core::cmp::Ordering;

#[derive(Copy, Clone)]
pub struct Exact<'a>(pub &'a [f32]);
impl Ord for Exact<'_> {
    fn cmp(&self, rhs: &Self) -> Ordering {
        self.0
            .iter()
            .zip(rhs.0)
            .map(|(x, y)| x.total_cmp(y))
            .find(|o| *o != Ordering::Equal)
            .unwrap_or_else(|| self.0.len().cmp(&rhs.0.len()))
    }
}
impl PartialOrd for Exact<'_> {
    fn partial_cmp(&self, rhs: &Self) -> Option<Ordering> {
        Some(self.cmp(rhs))
    }
}
impl PartialEq for Exact<'_> {
    fn eq(&self, rhs: &Self) -> bool {
        self.cmp(rhs) == Ordering::Equal
    }
}
impl Eq for Exact<'_> {}

pub struct Partition {
    pub owners: Vec<usize>,
    uses: Vec<usize>,
    last: Vec<usize>,
}
impl Partition {
    #[cfg(test)]
    pub fn multiplicity(&self, owner: usize) -> usize {
        self.uses.iter().filter(|&&i| i == owner).count()
    }
    pub fn new<K: Ord>(keys: impl IntoIterator<Item = K>) -> Self {
        Self::indexed(keys).0
    }
    // The same index can drive address-ordered transport. Values name
    // first-use slots so reordering I/O never reorders consumers.
    pub fn indexed<K: Ord>(keys: impl IntoIterator<Item = K>) -> (Self, BTreeMap<K, usize>) {
        let mut index = BTreeMap::new();
        let mut owners = Vec::new();
        let mut last = Vec::new();
        let mut uses = Vec::new();
        for (i, key) in keys.into_iter().enumerate() {
            let j = *index.entry(key).or_insert_with(|| {
                owners.push(i);
                last.push(i);
                owners.len() - 1
            });
            last[j] = i;
            uses.push(j);
        }
        (Self { owners, uses, last }, index)
    }
    pub fn expand<T: Clone + Default>(&self, mut results: Vec<T>) -> Vec<T> {
        assert_eq!(self.owners.len(), results.len());
        if results.len() == self.uses.len() {
            return results;
        }
        self.uses
            .iter()
            .copied()
            .enumerate()
            .map(|(i, j)| {
                if i == self.last[j] {
                    core::mem::take(&mut results[j])
                } else {
                    results[j].clone()
                }
            })
            .collect()
    }
}

// Only Routes can create a routed selection. A single selection is consumed
// by the entire projection group, including a deferred down projection.
pub struct Selection(Option<(usize, usize)>);
impl Selection {
    pub const DENSE: Self = Self(None);
    pub fn extent(&self, off: usize, len: usize, count: usize, pitch: usize) -> (usize, usize) {
        let id = match self.0 {
            None => {
                assert!(count == 1 && pitch == 0, "routed operand needs selection");
                0
            }
            Some((id, domain)) => {
                assert!(count == domain && pitch != 0, "incompatible routing domain");
                id
            }
        };
        assert!(len > 0 && len % count == 0, "invalid operand extent");
        let bytes = len / count;
        assert!(pitch == 0 || pitch >= bytes, "overlapping expert extents");
        let start = off.checked_add(id.checked_mul(pitch).unwrap()).unwrap();
        (start, bytes)
    }
}

include!("../.local/system/release.rs");

// Group a relation by physical producer. Each run of equal release
// coordinates starts with its last arriving value. Earlier arrivals have
// a single destination in the run, independent of the producer's layout.
enum Delivery {
    Hold(usize),
    Drain(core::ops::Range<usize>),
}
pub struct Use {
    pub position: usize,
    rank: usize,
    delivery: Delivery,
}
pub struct Routes {
    experts: usize,
    groups: BTreeMap<usize, Vec<Use>>,
    shape: Vec<usize>,
    slots: usize,
}
impl Routes {
    pub fn new(selections: &[Vec<usize>], experts: usize) -> Self {
        let mut groups: BTreeMap<usize, Vec<Use>> = BTreeMap::new();
        let mut slots = 0;
        for (position, ids) in selections.iter().enumerate() {
            let mut first = 0;
            while first < ids.len() {
                let leader = ids[first];
                let mut end = first + 1;
                while end < ids.len() && release(leader, ids[end]) == leader {
                    end += 1;
                }
                let start = slots;
                slots += end - first - 1;
                for (delta, &expert) in ids[first..end].iter().enumerate() {
                    assert!(expert < experts, "unknown expert");
                    let group = groups.entry(expert).or_default();
                    assert!(
                        group.last().is_none_or(|u| u.position != position),
                        "duplicate expert"
                    );
                    let delivery = if delta == 0 {
                        Delivery::Drain(start..slots)
                    } else {
                        Delivery::Hold(start + delta - 1)
                    };
                    group.push(Use {
                        position,
                        rank: first + delta,
                        delivery,
                    });
                }
                first = end;
            }
        }
        Self {
            groups,
            experts,
            slots,
            shape: selections.iter().map(Vec::len).collect(),
        }
    }

    pub fn prepare<P>(self, mut plan: impl FnMut(Selection) -> P) -> Scheduled<P> {
        Scheduled {
            shape: self.shape,
            slots: self.slots,
            groups: self
                .groups
                .into_iter()
                .map(|(expert, uses)| (plan(Selection(Some((expert, self.experts)))), uses))
                .collect(),
        }
    }
}
pub struct Scheduled<P> {
    groups: Vec<(P, Vec<Use>)>,
    shape: Vec<usize>,
    slots: usize,
}
#[derive(Default)]
pub struct Traffic {
    pub terms: usize,
    pub held: usize,
    pub carries: usize,
    pub full: usize,
    pub peak: usize,
}
impl<P> Scheduled<P> {
    #[cfg(any(test, target_os = "none"))]
    pub fn plans(&self) -> impl Iterator<Item = &P> {
        self.groups.iter().map(|(p, _)| p)
    }
    pub fn shape(&self) -> &[usize] {
        &self.shape
    }
    // One owned carry per nonempty partition. Count complete output rows
    // at producer return, before releasing any of that producer's values.
    // This excludes provider-private intermediate and projection scratch.
    pub fn fold<T>(
        self,
        mut compute: impl FnMut(P, &[Use]) -> Vec<T>,
        mut update: impl FnMut(&mut Option<T>, usize, usize, T),
        traffic: &mut Traffic,
    ) -> Vec<Option<T>> {
        let mut waiting: Vec<Option<T>> = (0..self.slots).map(|_| None).collect();
        let mut result: Vec<Option<T>> = self.shape.iter().map(|_| None).collect();
        let mut held = 0;
        let mut carries = 0;
        let mut count = 0;
        for (plan, uses) in self.groups {
            let values = compute(plan, &uses);
            assert_eq!(values.len(), uses.len(), "incomplete contraction");
            traffic.peak = traffic.peak.max(held + carries + values.len());
            for (u, value) in uses.into_iter().zip(values) {
                let i = u.position;
                match u.delivery {
                    Delivery::Hold(index) => {
                        assert!(waiting[index].replace(value).is_none(), "double assignment");
                        held += 1;
                    }
                    Delivery::Drain(range) => {
                        let acc = &mut result[i];
                        assert_eq!(acc.is_none(), u.rank == 0);
                        carries += usize::from(u.rank == 0);
                        held -= range.len();
                        count += range.len() + 1;
                        update(acc, i, u.rank, value);
                        for (j, index) in range.enumerate() {
                            let next = waiting[index].take().expect("missing contribution");
                            update(acc, i, u.rank + j + 1, next);
                        }
                        assert!(acc.is_some(), "unsettled carry");
                    }
                }
            }
        }
        assert_eq!(held, 0);
        assert_eq!(count, self.shape.iter().sum::<usize>());
        traffic.terms += count;
        traffic.carries += carries;
        traffic.held += self.slots;
        traffic.full = traffic.full.max(count);
        result
    }
}

// The first update owns the term and may reuse its allocation. Subsequent
// updates have an exclusive accumulator and a read-only contribution.
pub fn push<T, S>(
    carry: &mut Option<Vec<T>>,
    mut row: Vec<T>,
    scale: S,
    begin: fn(&mut [T], S),
    step: fn(&mut [T], &[T], S),
) {
    match carry {
        None => {
            begin(&mut row, scale);
            *carry = Some(row);
        }
        Some(out) => {
            assert_eq!(out.len(), row.len());
            step(out, &row, scale);
        }
    }
}

pub fn finish<T, S>(
    carries: Vec<Option<Vec<T>>>,
    rows: Vec<Vec<T>>,
    scalars: Vec<Vec<S>>,
    begin: fn(&mut [T], S),
    step: fn(&mut [T], &[T], S),
) -> Vec<Vec<T>> {
    assert_eq!(carries.len(), rows.len());
    assert_eq!(carries.len(), scalars.len());
    carries
        .into_iter()
        .zip(rows)
        .zip(scalars)
        .map(|((mut carry, row), mut s)| {
            assert_eq!(s.len(), 1, "expected one scalar per terminal term");
            push(&mut carry, row, s.pop().unwrap(), begin, step);
            carry.unwrap()
        })
        .collect()
}

// Compiled operand spans are disjoint within one verified volume. Claims
// expire together when a causal frontier closes. A new generated token
// depends on that frontier's readout, so it cannot be admitted early.
#[derive(Default)]
pub struct Claims {
    seen: alloc::collections::BTreeSet<usize>,
}
impl Claims {
    pub fn claim(&mut self, base: usize) {
        assert!(
            self.seen.insert(base),
            "duplicate coefficient stream in frontier"
        )
    }
    pub fn len(&self) -> usize {
        self.seen.len()
    }
}

// The end of each contiguous suffix of confirmed byte demands. Only
// transport crosses an operand boundary. The consumers remain ordered.
pub fn boundaries<const N: usize>(parts: [(usize, usize, usize); N]) -> [usize; N] {
    let mut ends = parts.map(|(_, base, bytes)| {
        assert!(bytes > 0);
        base.checked_add(bytes).expect("operand overflow")
    });
    for i in (1..N).rev() {
        if parts[i - 1].0 == parts[i].0 && ends[i - 1] == parts[i].1 {
            ends[i - 1] = ends[i];
        }
    }
    ends
}
