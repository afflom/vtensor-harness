// Independent event ledger. The oracle keeps whole histories and recomputes
// balances from scratch. It has no parent links, sorted victim set or trie.
extern crate alloc;
#[path = "../src/paths.rs"]
mod paths;
use paths::{Paths, Prefix, ROOT};
use std::collections::BTreeMap;

#[derive(Debug, PartialEq)]
struct Account {
    balance: i64,
    minimum: i64,
}
fn fold(events: &[usize]) -> Account {
    let mut a = Account {
        balance: 0,
        minimum: 0,
    };
    for &event in events {
        a.balance += if event == 0 { -1 } else { 2 };
        a.minimum = a.minimum.min(a.balance);
    }
    a
}
fn observe(a: &Account) -> Vec<f32> {
    vec![a.balance as f32, -(a.minimum.unsigned_abs() as f32)]
}
fn bits(output: Option<&Vec<f32>>) -> Option<Vec<u32>> {
    output.map(|v| v.iter().map(|x| x.to_bits()).collect())
}
struct Entry {
    handle: Prefix,
    epoch: usize,
    charge: usize,
    observed: bool,
}
#[derive(Default)]
struct Ledger {
    actual: Paths<Account>,
    flat: BTreeMap<Vec<usize>, Entry>,
    issued: Prefix,
}
impl Ledger {
    fn supply(&mut self, events: &[usize], epoch: usize, complete: bool) {
        let mut parent = ROOT;
        for end in 1..=events.len() {
            let path = &events[..end];
            let account = fold(path);
            let terminal = complete && end == events.len();
            let output = terminal.then(|| observe(&account));
            let charge = end + account.balance.unsigned_abs() as usize;
            let id = self
                .actual
                .publish(parent, path[end - 1], account, output, charge, epoch);
            if let Some(entry) = self.flat.get_mut(path) {
                assert_eq!(id, entry.handle);
                entry.epoch = epoch;
                entry.observed |= terminal;
            } else {
                assert!(id > self.issued);
                self.issued = id;
                self.flat.insert(
                    path.to_vec(),
                    Entry {
                        handle: id,
                        epoch,
                        charge,
                        observed: terminal,
                    },
                );
            }
            parent = id;
        }
        self.check();
    }
    fn demand(&mut self, events: &[usize], epoch: usize) {
        let (mut n, mut tip, mut result) = (0, ROOT, None);
        for end in 1..=events.len() {
            let Some(entry) = self.flat.get_mut(&events[..end]) else {
                break;
            };
            entry.epoch = epoch;
            if end == events.len() {
                if !entry.observed {
                    break;
                }
                result = Some(observe(&fold(events)));
            }
            n = end;
            tip = entry.handle;
        }
        for boundary in 0..=events.len() + 1 {
            let r = self.actual.resolve(events, epoch, boundary);
            assert_eq!((r.matched, r.tip), (n, tip));
            assert_eq!(
                r.live,
                if boundary > 0 && boundary <= n {
                    self.flat[&events[..boundary]].handle
                } else {
                    ROOT
                }
            );
            assert_eq!(bits(r.readout), bits(result.as_ref()));
        }
    }
    fn settle(&mut self, budget: usize, protected: Option<usize>) {
        if let Some(pin) = protected {
            self.actual.prune(budget, Some(pin));
        } else {
            self.actual.trim(budget);
        }
        while self.amount() > budget {
            let victim = self
                .flat
                .iter()
                .filter(|(_, v)| Some(v.epoch) != protected)
                .min_by(|(_, a), (_, b)| a.epoch.cmp(&b.epoch).then(b.handle.cmp(&a.handle)))
                .map(|(k, _)| k.clone());
            let Some(path) = victim else { break };
            assert!(!self
                .flat
                .keys()
                .any(|q| q.len() > path.len() && q.starts_with(&path)));
            self.flat.remove(&path);
        }
        self.check();
    }
    fn amount(&self) -> usize {
        self.flat.values().map(|e| e.charge).sum()
    }
    fn check(&self) {
        assert_eq!(self.flat.len(), self.actual.len());
        assert_eq!(self.amount(), self.actual.bytes);
        for (key, v) in &self.flat {
            let (&event, path) = key.split_last().unwrap();
            let parent = if path.is_empty() {
                ROOT
            } else {
                self.flat[path].handle
            };
            let entry = self.actual.get(parent, event).unwrap();
            assert_eq!(entry.id, v.handle);
            assert_eq!(entry.state, fold(key));
            let result = v.observed.then(|| observe(&fold(key)));
            assert_eq!(bits(entry.readout.as_ref()), bits(result.as_ref()));
        }
    }
}

#[test]
fn divergent_event_ledgers() {
    let mut histories = vec![vec![]];
    for length in 1..=4 {
        for code in 0..(1 << length) {
            histories.push((0..length).map(|bit| (code >> bit) & 1).collect());
        }
    }
    for a in &histories {
        for b in &histories {
            let mut budget = 0;
            loop {
                let mut ledger = Ledger::default();
                ledger.supply(a, 1, true);
                ledger.supply(b, 2, false);
                ledger.demand(b, 3);
                ledger.supply(b, 3, true);
                ledger.demand(a, 4);
                let total = ledger.amount();
                ledger.settle(budget, Some(4));
                ledger.demand(b, 5);
                ledger.settle(budget, None);
                ledger.demand(a, 6);
                ledger.supply(b, 7, true);
                ledger.demand(b, 8);
                ledger.settle(0, None);
                if budget > total {
                    break;
                }
                budget += 1;
            }
        }
    }
}

struct Meter {
    corrections: std::collections::VecDeque<(i64, i64)>,
}
fn sample(meter: &mut Meter, frame: &[i64], mut total: i64) -> i64 {
    include!(env!("TIMELINE"))
}

#[test]
fn ordered_corrections() {
    let changes = [(-2, -7), (0, 3), (0, 2), (8, -4), (12, 9)];
    for start in -3..=13 {
        for end in start..=13 {
            let mut meter = Meter {
                corrections: changes.into(),
            };
            let mut sum = sample(&mut meter, &[], 0);
            assert_eq!(sum, 0);
            assert_eq!(meter.corrections.len(), changes.len());
            for (frame, baseline) in [
                (&[start, 2, -4][..], -2),
                (&[end, 1][..], -1),
                (&[end][..], -1),
            ] {
                sum = sample(&mut meter, frame, sum);
                let expected = changes
                    .iter()
                    .filter(|v| v.0 <= frame[0])
                    .map(|v| v.1)
                    .sum::<i64>();
                assert_eq!(sum, baseline + expected);
                let pending: Vec<_> = changes.into_iter().filter(|v| v.0 > frame[0]).collect();
                assert_eq!(meter.corrections, pending);
            }
        }
    }
}
