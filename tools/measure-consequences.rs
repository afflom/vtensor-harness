#![allow(dead_code)]
#![forbid(unsafe_code)]
#[cfg(target_arch = "wasm32")]
use super::Instant;
use disclosed as product;
use disclosed::*;
#[path = "../prism/products/ordered.rs"]
mod ordered;
#[cfg(not(target_arch = "wasm32"))]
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
pub fn main() {
    let mut args = std::env::args()
        .skip(1)
        .map(|n| n.parse::<usize>().unwrap());
    let width = args.next().unwrap();
    let stride = args.next().unwrap();
    let mut operands = Vec::new();
    std::io::stdin().read_to_end(&mut operands).unwrap();
    println!("{}", measure(&operands, width, stride));
}
pub fn measure(operands: &[u8], width: usize, stride: usize) -> String {
    let unit = stride + size_of::<[u8; 32]>();
    assert!(operands.len().is_multiple_of(unit));
    let (operands, coordinates) = operands.split_at(operands.len() / unit * stride);
    let (gate, up) = operands.split_at(operands.len() / 2);
    assert_eq!(gate.len(), up.len());
    assert_eq!(gate.len() % stride, 0);
    let formats: Vec<_> = [Grid::Indexed, Grid::Explicit]
        .into_iter()
        .filter(|g| stride % (width / LANES * g.bytes()) == 0)
        .collect();
    assert_eq!(formats.len(), 1);
    let grid = formats[0];
    #[cfg(not(target_arch = "wasm32"))]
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
    use Traversal::{Activation as Pairs, Canonical, Mirrored, Parallel, Prepared, Rows};
    let orders = [Rows, Pairs, Canonical, Parallel, Mirrored, Prepared];
    let at = Instant::now();
    let mut visits_space = vec![Visit::default(); visits(inputs.len()).unwrap()];
    let plan = Schedule::disclose(&inputs, &selection, &mut visits_space).unwrap();
    let disclosed = at.elapsed().as_nanos();
    let at = Instant::now();
    let mut program = vec![IndexBlock::empty(); plan.blocks().unwrap()];
    let cold = plan;
    let plan = cold.prepare(&mut program).unwrap();
    let preparation = at.elapsed().as_nanos();
    let output_len = plan.outputs().unwrap();
    let activation_bytes = cold.bytes_for(Pairs).unwrap();
    let mut direct = vec![0.; output_len];
    plan.direct(&mut direct).unwrap();
    let equal = |v: &[f32]| {
        v.iter()
            .zip(&direct)
            .all(|(a, b)| a.to_bits() == b.to_bits())
    };
    let mut samples = vec![Vec::<u128>::new(); orders.len()];
    let mut built = vec![Work::default(); orders.len()];
    // Each method occupies each position once in either direction. Time
    // acquisition, construction and retirement of the method-specific
    // workspace. Output remains live for the consumer and is checked below.
    let trials = (0..orders.len()).flat_map(|offset| {
        let cycle = orders
            .iter()
            .copied()
            .enumerate()
            .cycle()
            .skip(offset)
            .take(orders.len())
            .collect::<Vec<_>>();
        cycle.clone().into_iter().chain(cycle.into_iter().rev())
    });
    for (i, order) in trials {
        let start = Instant::now();
        let mut result = vec![0.; output_len];
        let mut scratch = vec![0; plan.slots_for(order)];
        let work = plan.evaluate(order, &mut scratch, &mut result).unwrap();
        std::hint::black_box(&result);
        drop(scratch);
        samples[i].push(start.elapsed().as_nanos());
        assert!(equal(&result), "{order:?}");
        if samples[i].len() > 1 {
            assert_eq!(built[i], work)
        }
        built[i] = work;
    }
    let mean = |i: usize| samples[i].iter().sum::<u128>() / samples[i].len() as u128;
    let first = |i: usize| {
        mean(i)
            + disclosed
            + if orders[i] == Prepared {
                preparation
            } else {
                0
            }
    };
    let quotes = || {
        orders.into_iter().enumerate().map(|(i, order)| Quote {
            order,
            ticks: first(i),
            competing_bytes: 0,
        })
    };
    let grant = orders
        .iter()
        .map(|&o| plan.bytes_for(o).unwrap())
        .max()
        .unwrap();
    let winner = cold.select(grant, quotes()).unwrap();
    let warm = plan
        .select(
            grant,
            orders.into_iter().enumerate().map(|(i, order)| Quote {
                order,
                ticks: mean(i) + disclosed,
                competing_bytes: 0,
            }),
        )
        .unwrap();
    let mut output = vec![0.; output_len];
    let mut scratch = vec![0; plan.slots_for(winner)];
    let mut storage = vec![
        IndexBlock::empty();
        if winner == Prepared {
            cold.blocks().unwrap()
        } else {
            0
        }
    ];
    let (selected, _) = cold
        .dispatch(grant, quotes(), &mut storage, &mut scratch, &mut output)
        .unwrap();
    drop(storage);
    drop(scratch);
    assert_eq!(winner, selected);
    assert!(equal(&output));
    let integer_blocks = output_len * inputs.len();
    let mut measurements = Vec::new();
    for (i, order) in orders.into_iter().enumerate() {
        let slots = plan.slots_for(order);
        let mut scratch = vec![i16::MAX; slots];
        if slots > 0 {
            assert!(plan
                .evaluate(order, &mut scratch[1..], &mut output)
                .is_none());
        }
        if matches!(order, Canonical | Parallel | Mirrored | Prepared) {
            let mut seen = vec![false; integer_blocks];
            let work = plan
                .oriented(order, &mut scratch, &mut output, |row, k, integer| {
                    assert_eq!(
                        plan.check_integer(row, k, integer),
                        Some(true),
                        "{order:?} row {row}, block {k}"
                    );
                    assert!(!std::mem::replace(&mut seen[row * inputs.len() + k], true));
                })
                .unwrap();
            assert!(seen.iter().all(|&v| v));
            assert_eq!(work, built[i]);
            assert!(equal(&output));
        }
        measurements.push(format!(r#"{{"order":"{order:?}","samplesNs":{:?},"meanNs":{},"costNs":{},"bytes":{},"residentBytes":{},"tableBytes":{},"vectors":{},"pairs":{}}}"#,samples[i],mean(i),first(i),cold.bytes_for(order).unwrap(),plan.bytes_for(order).unwrap(),slots*size_of::<i16>(),built[i].vectors,built[i].pairs));
    }
    let measurements = measurements.join(",");
    let direct_ns = mean(0);
    let activation_ns = mean(1);
    let direct_samples = &samples[0];
    let activation_samples = &samples[1];
    let work = built[1];
    // Rebind exactly the same immutable weights to a changed activation.
    // No encoded contribution or prior floating point sum can leak through.
    let changed: Vec<_> = x.iter().map(|v| v.map(|n| n.wrapping_add(1))).collect();
    let other: Vec<_> = changed
        .iter()
        .map(|codes| Activation { scale: -0.5, codes })
        .collect();
    let mut next_visits = vec![Visit::default(); visits(other.len()).unwrap()];
    let start = Instant::now();
    let next = plan.rebind(&other, &mut next_visits).unwrap();
    let rebind = start.elapsed().as_nanos();
    let mut expected = vec![0.; output_len];
    next.direct(&mut expected).unwrap();
    assert_ne!(expected, direct);
    let start = Instant::now();
    let mut scratch = vec![0; next.slots_for(warm)];
    let repeat = next
        .run(
            grant,
            orders.into_iter().enumerate().map(|(i, order)| Quote {
                order,
                ticks: mean(i) + rebind,
                competing_bytes: 0,
            }),
            &mut scratch,
            &mut output,
        )
        .unwrap();
    drop(scratch);
    let reuse_ns = start.elapsed().as_nanos();
    assert_eq!(repeat, warm);
    assert!(expected
        .iter()
        .zip(&output)
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    // Compare the same two activations with no product-table dependency.
    // Preserve the exact disclosed gate/up mapping and row reduction order.
    let start = Instant::now();
    let leaves: Vec<_> = selection
        .iter()
        .flat_map(|s| [s.gate, s.up])
        .zip(coordinates.as_chunks::<32>().0)
        .map(|(m, &digest)| {
            let rows = m.bytes.len() / (m.grid.bytes() * inputs.len());
            let extent = ordered::Extent::new(digest, m.grid, inputs.len(), rows).unwrap();
            let key = extent.key();
            let sealed =
                symbols::Sealed::prepare(key, m.bytes, vec![symbols::Block::EMPTY; key.blocks()])
                    .unwrap();
            (extent, sealed, m.bytes)
        })
        .collect();
    assert_eq!(leaves.len(), selection.len() * 2);
    let symbol_preparation = start.elapsed().as_nanos();
    let alphabet = symbols::basis(grid);
    #[cfg(target_arch = "x86_64")]
    let host = super::x86::Kernel::admit(grid);
    #[cfg(target_arch = "x86_64")]
    let symbol_host = if host.is_some() { "avx2" } else { "portable" };
    #[cfg(not(target_arch = "x86_64"))]
    let symbol_host = if cfg!(target_feature = "simd128") {
        "simd128"
    } else {
        "portable"
    };
    let mut symbol_samples = Vec::new();
    let mut checked = 0;
    for (schedule, x, y) in [(plan, &inputs, &direct), (next, &other, &expected)] {
        let activation: Vec<_> = x
            .iter()
            .map(|v| symbols::Operand::new(v.codes, v.scale).unwrap())
            .collect();
        let mut j = 0;
        for (_, w, _) in &leaves {
            for row in w.blocks().chunks_exact(activation.len()) {
                for (k, (weight, a)) in row.iter().zip(&activation).enumerate() {
                    let integer = weight.integer(&alphabet, a);
                    assert_eq!(schedule.check_integer(j, k, integer), Some(true));
                    #[cfg(target_arch = "x86_64")]
                    if let Some(kernel) = host {
                        assert_eq!(kernel.integer(weight, a), integer);
                    }
                    checked += 1;
                }
                j += 1;
            }
        }
        assert_eq!(j, y.len());
        for _ in 0..samples[0].len() / 2 {
            let start = Instant::now();
            let activation: Vec<_> = x
                .iter()
                .map(|v| symbols::Operand::new(v.codes, v.scale).unwrap())
                .collect();
            let mut result = vec![0.; output_len];
            let group: [&[symbols::Operand]; 1] = [&activation];
            let fold = ordered::Plan::resolve(&group).unwrap();
            for ((extent, leaf, _), out) in leaves
                .iter()
                .zip(result.chunks_exact_mut(output_len / leaves.len()))
            {
                #[cfg(target_arch = "x86_64")]
                if let Some(kernel) = host {
                    kernel
                        .fold(super::x86::View::Resident(leaf.blocks()), &group, 0, out)
                        .unwrap();
                    continue;
                }
                fold.fold(extent.sealed(leaf).unwrap(), 0, out).unwrap();
            }
            drop(activation);
            std::hint::black_box(&result);
            symbol_samples.push(start.elapsed().as_nanos());
            assert!(result
                .iter()
                .zip(y)
                .all(|(a, b)| a.to_bits() == b.to_bits()));
        }
    }
    // Untimed. Resolve a real two-position group once, then change both
    // input and leaf order without regenerating the immutable coordinates.
    let ordered_words = {
        let bind = |x: &[disclosed::Activation<'_>]| {
            x.iter()
                .map(|v| symbols::Operand::new(v.codes, v.scale).unwrap())
                .collect::<Vec<_>>()
        };
        let a = bind(&inputs);
        let b = bind(&other);
        let x: [&[symbols::Operand]; 2] = [&a, &b];
        let reversed = [x[1], x[0]];
        let forward = ordered::Plan::resolve(&x).unwrap();
        let reverse = ordered::Plan::resolve(&reversed).unwrap();
        let rows = output_len / leaves.len();
        let mut values = vec![0.; rows * x.len()];
        let mut ordered_words = 0;
        for (i, (extent, leaf, bytes)) in leaves.iter().enumerate().rev() {
            let mut grant = vec![symbols::Block::EMPTY; extent.key().blocks()];
            let published = forward
                .publish(*extent, bytes, &mut grant, &mut values)
                .unwrap();
            assert_eq!(published.key(), leaf.key());
            let verify = |out: &[f32], first: &[f32], second: &[f32]| {
                for (r, pair) in out.chunks_exact(2).enumerate() {
                    let j = i * rows + r;
                    assert_eq!(
                        [pair[0].to_bits(), pair[1].to_bits()],
                        [first[j].to_bits(), second[j].to_bits()]
                    );
                }
            };
            verify(&values, &direct, &expected);
            ordered_words += values.len();
            for projection in [
                published,
                extent.sealed(leaf).unwrap(),
                extent.encoded(bytes).unwrap(),
            ] {
                reverse.fold(projection, 0, &mut values).unwrap();
                verify(&values, &expected, &direct);
                ordered_words += values.len();
            }
        }
        ordered_words
    };
    let symbol_mean = symbol_samples.iter().sum::<u128>() / symbol_samples.len() as u128;
    let symbol_bytes = inputs.len() * size_of::<symbols::Operand>();
    let words: Vec<u32> = direct
        .iter()
        .chain(&expected)
        .map(|x| x.to_bits())
        .collect();
    // Address the exact ordered operands, including the independent scale
    // at each block. This encoding is the same on both hosts.
    let activation: Vec<u8> = inputs
        .iter()
        .chain(&other)
        .flat_map(|x| {
            x.scale
                .to_le_bytes()
                .into_iter()
                .chain(x.codes.iter().map(|v| *v as u8))
        })
        .collect();
    let report = format!(
        r#""symbols":{{"host":"{symbol_host}","orderedWords":{ordered_words},"blocks":{checked},"activationBytes":{symbol_bytes},"prepareNs":{symbol_preparation},"samplesNs":{symbol_samples:?},"meanNs":{symbol_mean}}},"activation":{activation:?},"referenceWords":{words:?},"preparedNs":{preparation},"rebindNs":{rebind},"changedExecutionNs":{reuse_ns},"grantBytes":{grant},"residentTraversal":"{warm:?}","canonicalVectors":{},"integerBlocksMatched":{integer_blocks},"traversals":[{measurements}],"selectedTraversal":"{selected:?}","blockVectorBuilds":{},"blockPairBuilds":{},"blockStorageBytes":{activation_bytes},"blockSamplesNs":{activation_samples:?},"directSamplesNs":{direct_samples:?},"blockPlanningNs":{disclosed},"blockExecutionNs":{activation_ns},"directExecutionNs":{direct_ns},"rowsMatched":{output_len}"#,
        built[2].vectors, work.vectors, work.pairs
    );
    #[cfg(target_arch = "wasm32")]
    {
        format!("{{{report}}}")
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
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
        // Independent quotient of the signed census. Complement all sign
        // bits, then use the lesser rank of each two-element orbit.
        let canonical = stats
            .all
            .borrow()
            .iter()
            .filter_map(|key| {
                let id = key.coordinate();
                let rank = (id >> u32::BITS).checked_sub(1)?;
                let sign_mask = (1u64 << size_of::<u32>()) - 1;
                Some((rank.min(rank ^ sign_mask), id as u32))
            })
            .collect::<HashSet<_>>()
            .len();
        assert_eq!(canonical, built[2].vectors);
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
        assert_eq!(rows, output_len);
        format!(
            r#"{{{report},"disclosedVectorBuilds":{once},"disclosedPairBuilds":{halves},"disclosedLiveValuePeakBytes":{peak},"disclosedMapCapacityBytesExcludingOverhead":{metadata},"distinctVectors":{unique},"vectorBuilds":{},"vectorHits":{},"pairBuilds":{},"pairHits":{},"publicationBytes":{}}}"#,
            stats.builds[0].get(),
            stats.hits[0].get(),
            stats.builds[1].get(),
            stats.hits[1].get(),
            gate.len()
        )
    }
}
