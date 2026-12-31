//! Isolated settlement. Count allocator requests above the initial live
//! set. No inference, stdout, unrelated threads or test harness in scope.
#![allow(dead_code)]
extern crate alloc;
#[path = "../src/demand.rs"]
mod demand;
#[path = "../.local/system/platform.rs"]
mod platform;
#[cfg(subject)]
mod reuse {
    include!(env!("REALIZATION"));
}
#[cfg(not(subject))]
#[cfg_attr(archived, path = "../checks/weave/reuse.rs")]
#[cfg_attr(not(archived), path = "../src/reuse.rs")]
mod reuse;
mod packed {
    pub type Packet = (f32, ());
    pub type Group = (f32, (), ());
}
use reuse::{Key, Operator, Products};
use std::alloc::{GlobalAlloc, Layout, System};
use std::rc::Rc;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

struct Meter;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);
static CALLS: AtomicUsize = AtomicUsize::new(0);

fn record(n: usize) {
    PEAK.fetch_max(LIVE.fetch_add(n, Relaxed) + n, Relaxed);
    CALLS.fetch_add(1, Relaxed);
}

// Record requested live bytes. System may round up or move an allocation
// during resize. Neither fragmentation nor allocator-internal copies count.
unsafe impl GlobalAlloc for Meter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let p = System.alloc(layout);
        if !p.is_null() {
            record(layout.size());
        }
        p
    }
    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        LIVE.fetch_sub(layout.size(), Relaxed);
        System.dealloc(p, layout);
    }
    unsafe fn realloc(&self, p: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        let q = System.realloc(p, layout, size);
        if !q.is_null() {
            LIVE.fetch_sub(layout.size(), Relaxed);
            record(size);
        }
        q
    }
}
#[global_allocator]
static ALLOCATOR: Meter = Meter;

fn measure(store: &mut Products, capacity: usize) -> (usize, usize) {
    let initial = LIVE.load(Relaxed);
    PEAK.store(initial, Relaxed);
    CALLS.store(0, Relaxed);
    store.settle(capacity);
    (PEAK.load(Relaxed) - initial, CALLS.load(Relaxed))
}

// Replay the scale of a captured demand, with synthetic prices and
// one result per input. Time settlement only. Alternating the withdrawal
// volume exposes the fixed cost of producing the complete order.
fn time_order(n: usize, trials: usize) {
    use std::time::Instant;
    let mut samples = [Vec::new(), Vec::new()];
    for trial in 0..trials {
        for (kind, list) in samples.iter_mut().enumerate() {
            let mut store = Products::default();
            for i in 0..n {
                let key = Key::Dense(Rc::new(vec![i as f32]));
                let op = Operator::Matrix(i);
                // Deterministic distinct costs over the captured range.
                let ticks = (i + trial).reverse_bits() as u64 >> (usize::BITS / 2);
                assert!(store.retain(op, &key, &vec![1.0], ticks, usize::MAX, |_, _| true));
            }
            let cap = if kind == 0 {
                store.charged - 1
            } else {
                store.charged / 2
            };
            let start = Instant::now();
            store.settle(cap);
            list.push(start.elapsed().as_nanos());
            assert!(store.charged <= cap);
        }
    }
    for (label, list) in ["one", "half"].into_iter().zip(&mut samples) {
        list.sort_unstable();
        println!(
            "{} trials of {n} results, withdraw {label}, median {} ns",
            list.len(),
            list[list.len() / 2]
        );
    }
}

#[cfg(observe)]
static COMPARISONS: AtomicUsize = AtomicUsize::new(0);
#[cfg(observe)]
static COORDINATES: AtomicUsize = AtomicUsize::new(0);
#[cfg(observe)]
fn comparison() {
    COMPARISONS.fetch_add(1, Relaxed);
}
#[cfg(observe)]
fn coordinates(n: usize) {
    COORDINATES.fetch_add(n, Relaxed);
}

// Exercise the same changing ledger in an archived and a current
// realization. The test observer records the exact release sequence.
#[cfg(observe)]
fn withdrawals() {
    for (owners, width) in [(1, 257), (257, 1), (31, 17)] {
        for group in [1, 2, 3, 7, 31, 257] {
            let mut store = Products::default();
            for i in (0..owners).rev() {
                let key = Key::Dense(Rc::new(vec![i as f32; 1 + i]));
                for j in (0..width).rev() {
                    let op = Operator::Matrix(j);
                    let output = vec![i as f32; 1 + j];
                    let cost = [0, 1, u64::MAX, 7][(i + j) % 4];
                    assert!(store.retain(op, &key, &output, cost, usize::MAX, |_, _| true));
                }
            }
            let step = store.charged.div_ceil(owners * width) * group;
            let mut turn = 0;
            while store.charged > 0 {
                let i = turn % owners;
                let key = Key::Dense(Rc::new(vec![i as f32; 1 + i]));
                if let Some(v) = store.get::<Vec<f32>>(Operator::Matrix(turn % width), &key) {
                    assert_eq!(v, vec![i as f32; 1 + turn % width]);
                }
                let before = store.charged;
                let target = before.saturating_sub(step).max(1);
                assert!(target < before);
                store.settle(target);
                assert!(store.charged <= target);
                println!(
                    "settled {before} {target} {} {:?}",
                    store.charged,
                    store.inventory()
                );
                turn += 1;
            }
        }
    }
}

#[cfg(observe)]
fn main() {
    withdrawals();
    eprintln!(
        "{} comparisons and {} coordinate conversions",
        COMPARISONS.load(Relaxed),
        COORDINATES.load(Relaxed)
    );
}

#[cfg(not(observe))]
fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if let [n, trials] = &args[..] {
        return time_order(n.parse().unwrap(), trials.parse().unwrap());
    }
    assert!(args.is_empty());
    for n in [2, 3, 9, 1000, 1025] {
        let key = Key::Dense(Rc::new(vec![1.0]));
        let mut store = Products::default();
        for i in 0..n {
            let op = Operator::Matrix(i);
            assert!(store.retain(op, &key, &vec![1.0], u64::MAX, usize::MAX, |_, _| true));
            // Same age and charge, distinct true rates even beyond the
            // point where the predecessor's fixed-point benefit saturated.
            for _ in 0..if i == 0 { 2 } else { 1 } {
                assert!(store.get::<Vec<f32>>(op, &key).is_some());
            }
        }
        let full = store.charged;
        assert_eq!(measure(&mut store, full), (0, 0));
        let (peak, calls) = measure(&mut store, full - 1);
        assert!(store.charged < full);
        println!("{n} live results, {peak} extra requested bytes, {calls} allocation or resize calls, first retained {}", store.ready(Operator::Matrix(0), &key));
        assert_eq!(store.ready(Operator::Matrix(0), &key), !cfg!(archived));
        assert_eq!(store.ready(Operator::Matrix(1), &key), cfg!(archived));
        assert_eq!(measure(&mut store, 0), (0, 0));
    }
}
