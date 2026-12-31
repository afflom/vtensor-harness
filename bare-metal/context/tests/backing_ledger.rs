// Direct finite ledger oracle. The target uses nested maps and a heap.
// This test prices individual allocations once, builds the live relation
// as a flat set, and recomputes its occupancy after each withdrawal.
use super::reuse::{Key, Operator, Products};
use std::rc::Rc;

fn key(input: usize) -> Key {
    Key::Dense(Rc::new(vec![input as f32; input + 1]))
}

fn references(key: &Key) -> usize {
    let Key::Dense(v) = key else { unreachable!() };
    Rc::strong_count(v)
}

fn price(_: usize, _: u64) -> bool {
    true
}

#[derive(Clone, Debug)]
struct Item {
    owner: usize,
    op: usize,
    backing: usize,
    result: usize,
    elapsed: u64,
    uses: usize,
    last: usize,
}

fn payload(owner: usize, op: usize) -> Vec<f32> {
    (0..(1 + owner) * (1 + op))
        .map(|n| f32::from_bits(((owner as u32) << 16) | ((op as u32) << 8) | n as u32))
        .collect()
}

fn inventory(live: &[Item]) -> (usize, usize, usize) {
    let mut keys = std::collections::BTreeMap::new();
    let mut bytes = 0;
    for item in live {
        keys.insert(item.owner, item.backing);
        bytes += item.result;
    }
    let shared = keys.values().sum::<usize>();
    (keys.len(), shared, bytes + shared)
}

fn score(x: &Item, live: &[Item], epoch: usize) -> (u128, usize, usize, usize) {
    let owners = live.iter().filter(|y| y.owner == x.owner).count();
    let attributed = (x.backing + owners - 1) / owners;
    let denominator = (x.result + attributed) as u128 * (epoch - x.last) as u128;
    let numerator = (x.elapsed as u128 * x.uses as u128).checked_mul(usize::MAX as u128);
    // The currently admitted law saturates at the target's wide bound.
    (
        numerator.unwrap_or(u128::MAX) / denominator,
        x.last,
        x.owner,
        x.op,
    )
}

fn check(live: &[Item], actual: &Products, keys: &[Key], ops: usize) {
    let (owners, shared, total) = inventory(live);
    assert_eq!(actual.inventory(), (owners, shared));
    assert_eq!(actual.charged, total);
    for (i, k) in keys.iter().enumerate() {
        let resident = live.iter().any(|v| v.owner == i);
        assert_eq!(references(k), 1 + usize::from(resident));
        for j in 0..ops {
            assert_eq!(
                actual.ready(Operator::Matrix(j), k),
                live.iter().any(|v| v.owner == i && v.op == j)
            );
        }
    }
    for j in 0..ops {
        assert_eq!(
            actual.contains(Operator::Matrix(j)),
            live.iter().any(|v| v.op == j)
        );
    }
}

#[test]
fn exact_physical_lifetime() {
    let keys: Vec<_> = (0..3).map(key).collect();
    let operations = 3;
    let mut trials = 0;
    for pattern in 1..(1usize << (operations * keys.len())) {
        let mut items = Vec::new();
        for (owner, k) in keys.iter().enumerate() {
            for op in 0..operations {
                let coordinate = owner * operations + op;
                if pattern & (1 << coordinate) == 0 {
                    continue;
                }
                let mut isolated = Products::default();
                let elapsed = [0, 1, 1, u64::MAX, 1, 4, 0, 17, 3][coordinate];
                let value = payload(owner, op);
                assert!(isolated.retain(
                    Operator::Matrix(op),
                    k,
                    &value,
                    elapsed,
                    usize::MAX,
                    price
                ));
                let (_, backing) = isolated.inventory();
                let result = isolated.charged - backing;
                assert!(backing > 0 && result > 0);
                items.push(Item {
                    owner,
                    op,
                    backing,
                    result,
                    elapsed,
                    uses: 1,
                    last: 0,
                });
            }
        }
        // Derive every discontinuity of the charge function. One byte
        // below each charge forces another withdrawal if one exists.
        let mut ranked = items.clone();
        for item in &mut ranked {
            if item.op == item.owner {
                item.uses += 1;
                item.last = 1;
            }
        }
        let mut order = ranked.clone();
        order.sort_by_key(|item| score(item, &ranked, 2));
        for n in 0..=order.len() {
            let capacity = inventory(&order[n..]).2;
            for cap in [capacity, capacity.saturating_sub(1)] {
                let mut actual = Products::default();
                let mut admitted = Vec::new();
                // Opposite order to the oracle's tie-breaking coordinate.
                for item in items.iter().rev() {
                    let k = &keys[item.owner];
                    let op = Operator::Matrix(item.op);
                    let value = payload(item.owner, item.op);
                    let before = inventory(&admitted).2;
                    admitted.push(item.clone());
                    let after = inventory(&admitted).2;
                    assert!(
                        !actual.retain(op, k, &value, item.elapsed, after - 1, |_, _| panic!(
                            "quote outside capacity"
                        ))
                    );
                    assert_eq!(actual.charged, before);
                    assert!(
                        actual.retain(op, k, &value, item.elapsed, after, |size, cost| {
                            assert_eq!((size, cost), (after - before, item.elapsed));
                            true
                        })
                    );
                }
                actual.settle(usize::MAX);
                for item in ranked.iter().filter(|v| v.last == 1) {
                    let value = actual
                        .get::<Vec<f32>>(Operator::Matrix(item.op), &key(item.owner))
                        .unwrap();
                    assert_eq!(value, payload(item.owner, item.op));
                }
                check(&ranked, &actual, &keys, operations);
                actual.settle(cap);
                let first = (0..=order.len())
                    .find(|&i| inventory(&order[i..]).2 <= cap)
                    .unwrap();
                check(&order[first..], &actual, &keys, operations);
                // A hit updates demand. Read survivors only after the eviction
                // decision, then compare every bit of every remaining product.
                for item in &order[first..] {
                    let output = actual
                        .get::<Vec<f32>>(Operator::Matrix(item.op), &keys[item.owner])
                        .unwrap();
                    let words = |xs: Vec<f32>| xs.into_iter().map(f32::to_bits).collect::<Vec<_>>();
                    assert_eq!(words(output), words(payload(item.owner, item.op)));
                }
                actual.settle(0);
                check(&[], &actual, &keys, operations);
                trials += 1;
            }
        }
    }
    println!("Checked {trials} ledger boundaries across nonempty shared-input relations");
}
