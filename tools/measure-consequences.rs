#![allow(dead_code)]
#![forbid(unsafe_code)]
use disclosed::*;
use std::time::Instant;
use std::{
    cell::{Cell, RefCell},
    collections::HashSet,
    io::Read,
};

struct Observation {
    entries: Vec<Published>,
    all: RefCell<HashSet<Contribution>>,
    builds: [Cell<u64>; 2],
    hits: [Cell<u64>; 2],
}
impl Consequences for Observation {
    fn resolve(&self, key: Contribution, build: impl FnOnce() -> i16) -> i16 {
        let i = usize::from(key.coordinate() >> u32::BITS == 0);
        self.all.borrow_mut().insert(key);
        let mut hit = true;
        let term = self.entries.as_slice().resolve(key, || {
            hit = false;
            self.builds[i].set(self.builds[i].get() + 1);
            build()
        });
        if hit {
            self.hits[i].set(self.hits[i].get() + 1);
        }
        term
    }
}
// Exact graph comparison for a fully disclosed selection. Later activations
// are unknown. Require a separate plan for a different demand stream.
#[derive(Default)]
struct Census {
    uses: RefCell<std::collections::HashMap<Contribution, usize>>,
}
impl Consequences for Census {
    fn resolve(&self, key: Contribution, build: impl FnOnce() -> i16) -> i16 {
        let first = {
            let mut uses = self.uses.borrow_mut();
            let count = uses.entry(key).or_default();
            *count += 1;
            *count == 1
        };
        // Only the first visit to a parent needs its partial operands.
        // This planning pass does not publish the returned arithmetic.
        if first && key.coordinate() >> u32::BITS != 0 {
            build();
        }
        0
    }
}
struct Live {
    uses: RefCell<std::collections::HashMap<Contribution, usize>>,
    results: RefCell<std::collections::HashMap<Contribution, i16>>,
    peak: Cell<usize>,
    builds: [Cell<usize>; 2],
}
impl Consequences for Live {
    fn resolve(&self, key: Contribution, build: impl FnOnce() -> i16) -> i16 {
        let future = {
            let mut uses = self.uses.borrow_mut();
            let count = uses.get_mut(&key).unwrap();
            *count = count.checked_sub(1).unwrap();
            *count > 0
        };
        let existing = {
            let mut live = self.results.borrow_mut();
            if future {
                live.get(&key).copied()
            } else {
                live.remove(&key)
            }
        };
        if let Some(value) = existing {
            return value;
        }
        let i = usize::from(key.coordinate() >> u32::BITS == 0);
        self.builds[i].set(self.builds[i].get() + 1);
        let value = build();
        if future {
            let mut live = self.results.borrow_mut();
            live.insert(key, value);
            self.peak.set(self.peak.get().max(live.len()));
        }
        value
    }
}
fn main() {
    let mut args = std::env::args()
        .skip(1)
        .map(|n| n.parse::<usize>().unwrap());
    let width = args.next().unwrap();
    let stride = args.next().unwrap();
    let mut operands = Vec::new();
    std::io::stdin().read_to_end(&mut operands).unwrap();
    let (gate, up) = operands.split_at(operands.len() / 2);
    assert_eq!(gate.len(), up.len());
    assert_eq!(gate.len() % stride, 0);
    let formats: Vec<_> = [Grid::Indexed, Grid::Explicit]
        .into_iter()
        .filter(|g| stride % (width / LANES * g.bytes()) == 0)
        .collect();
    assert_eq!(formats.len(), 1);
    let grid = formats[0];
    let pitch = width / LANES * grid.bytes();
    let x: Vec<[i8; LANES]> = (0..width / LANES)
        .map(|k| {
            core::array::from_fn(|j| (j as u8).rotate_left(k as u32).wrapping_add(k as u8) as i8)
        })
        .collect();
    let inputs: Vec<_> = x
        .iter()
        .map(|codes| Activation { scale: 1., codes })
        .collect();
    let selection: Vec<_> = gate
        .chunks_exact(stride)
        .zip(up.chunks_exact(stride))
        .map(|(g, u)| Selected {
            gate: Matrix { grid, bytes: g },
            up: Matrix { grid, bytes: u },
        })
        .collect();
    let mut visits_space = vec![Visit::default(); visits(inputs.len()).unwrap()];
    let at = Instant::now();
    let plan = Schedule::disclose(&inputs, &selection, &mut visits_space).unwrap();
    let mut scratch = vec![0; plan.slots()];
    let mut result = vec![0.; plan.outputs().unwrap()];
    let disclosed = at.elapsed().as_nanos();
    assert!(plan.execute(&mut scratch[1..], &mut result).is_none());
    let start = Instant::now();
    let work = plan.execute(&mut scratch, &mut result).unwrap();
    let activation_ns = start.elapsed().as_nanos();
    let activation_bytes = plan.bytes().unwrap();
    let mut direct = vec![0.; result.len()];
    let start = Instant::now();
    plan.direct(&mut direct).unwrap();
    let first_direct = start.elapsed().as_nanos();
    assert!(result
        .iter()
        .zip(&direct)
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    let start = Instant::now();
    plan.direct(std::hint::black_box(&mut direct)).unwrap();
    let second_direct = start.elapsed().as_nanos();
    let start = Instant::now();
    let reverse = plan
        .execute(std::hint::black_box(&mut scratch), &mut result)
        .unwrap();
    let second_activation = start.elapsed().as_nanos();
    assert_eq!(work, reverse);
    let activation_samples = [activation_ns, second_activation];
    let direct_samples = [first_direct, second_direct];
    let activation_ns = activation_samples.iter().sum::<u128>() / activation_samples.len() as u128;
    let direct_ns = direct_samples.iter().sum::<u128>() / direct_samples.len() as u128;
    let mut output = vec![0.; result.len()];
    let selected = plan
        .run(
            activation_bytes,
            [
                Quote {
                    order: Traversal::Activation,
                    ticks: activation_ns + disclosed,
                    competing_bytes: 0,
                },
                Quote {
                    order: Traversal::Rows,
                    ticks: direct_ns,
                    competing_bytes: 0,
                },
            ],
            &mut scratch,
            &mut output,
        )
        .unwrap();
    assert!(output
        .iter()
        .zip(&direct)
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    assert!(result
        .iter()
        .zip(&direct)
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    let stats = Observation {
        entries: (0..gate.len() / size_of::<Published>())
            .map(|_| Published::empty())
            .collect(),
        all: RefCell::new(HashSet::new()),
        builds: Default::default(),
        hits: Default::default(),
    };
    let census = Census::default();
    for blockrow in operands.chunks_exact(pitch) {
        for (block, v) in blockrow.chunks_exact(grid.bytes()).zip(&x) {
            Substitution::prepare(grid, block)
                .unwrap()
                .resolve(1., v, &census);
        }
    }
    let live = Live {
        uses: census.uses,
        results: Default::default(),
        peak: Default::default(),
        builds: Default::default(),
    };
    let mut rows = 0;
    for matrix in [gate, up] {
        for row in matrix.chunks_exact(pitch) {
            let (mut a, mut b, mut c) = (0.0, 0.0, 0.0);
            for (block, v) in row.chunks_exact(grid.bytes()).zip(&x) {
                a += Expert::prepare(grid, block).unwrap().term(1., v);
                c += Substitution::prepare(grid, block)
                    .unwrap()
                    .resolve(1., v, &live);
                b += Substitution::prepare(grid, block)
                    .unwrap()
                    .resolve(1., v, &stats);
            }
            assert_eq!(
                grid.normalize(a).unwrap().to_bits(),
                grid.normalize(b).unwrap().to_bits()
            );
            assert_eq!(
                grid.normalize(a).unwrap().to_bits(),
                grid.normalize(c).unwrap().to_bits()
            );
            rows += 1;
        }
    }
    let unique = stats
        .all
        .borrow()
        .iter()
        .filter(|key| key.coordinate() >> u32::BITS != 0)
        .count();
    assert!(live.results.borrow().is_empty());
    assert!(live.uses.borrow().values().all(|&v| v == 0));
    assert_eq!(live.builds[0].get(), unique);
    let once = live.builds[0].get();
    let halves = live.builds[1].get();
    let peak = live.peak.get() * size_of::<i16>();
    let metadata = live.uses.borrow().capacity() * size_of::<(Contribution, usize)>()
        + live.results.borrow().capacity() * size_of::<(Contribution, i16)>();
    assert_eq!(work.vectors, once);
    assert_eq!(work.pairs, halves);
    let Work { vectors, pairs } = work;
    println!("{{\"selectedTraversal\":\"{selected:?}\",\"blockVectorBuilds\":{vectors},\"blockPairBuilds\":{pairs},\"blockStorageBytes\":{activation_bytes},\"blockSamplesNs\":{activation_samples:?},\"directSamplesNs\":{direct_samples:?},\"blockPlanningNs\":{disclosed},\"blockExecutionNs\":{activation_ns},\"directExecutionNs\":{direct_ns},\"disclosedVectorBuilds\":{once},\"disclosedPairBuilds\":{halves},\"disclosedLiveValuePeakBytes\":{peak},\"disclosedMapCapacityBytesExcludingOverhead\":{metadata},\"rowsMatched\":{rows},\"distinctVectors\":{unique},\"vectorBuilds\":{},\"vectorHits\":{},\"pairBuilds\":{},\"pairHits\":{},\"publicationBytes\":{}}}",
        stats.builds[0].get(),stats.hits[0].get(),stats.builds[1].get(),stats.hits[1].get(),gate.len());
}
