// Exercise the executable projection with distinct, unordered event times.
// The region defines all queue movement, sign handling and accumulation.
use std::cmp::Reverse;
use std::collections::{BTreeMap, BinaryHeap};

#[derive(PartialOrd, Ord, Eq, PartialEq)]
enum Event {
    Debit(i64),
    Credit(i64),
}

fn project(
    mut pending: BinaryHeap<Reverse<(u64, Event)>>,
    mut total: i64,
    mut history: BTreeMap<u64, i64>,
) -> BTreeMap<u64, i64> {
    include!(env!("EVENT_LEDGER"))
}

fn main() {
    let events = [
        Reverse((7, Event::Credit(4))),
        Reverse((0, Event::Credit(8))),
        Reverse((9, Event::Debit(7))),
        Reverse((2, Event::Debit(3))),
    ];
    let expected = BTreeMap::from([(0, 10), (2, 7), (7, 11), (9, 4)]);
    assert_eq!(project(events.into(), 2, BTreeMap::new()), expected);
    assert_eq!(project(BinaryHeap::new(), 0, expected.clone()), expected);
}
