#[cfg(target_arch = "x86_64")]
use disclosed as product;
use disclosed::*;
#[cfg(target_arch = "x86_64")]
#[path = "leaf-x86.rs"]
mod x86;

fn matrix(grid: Grid, blocks: usize, rows: usize) -> Vec<u8> {
    let mut bytes = vec![0; grid.bytes() * blocks * rows];
    for (i, block) in bytes.chunks_exact_mut(grid.bytes()).enumerate() {
        for (j, b) in block.iter_mut().enumerate() {
            *b = (i as u8).wrapping_mul(j as u8).wrapping_add(j as u8);
        }
        let scale = if i % 2 == 0 { 0x3800_u16 } else { 0xb400_u16 };
        block[..2].copy_from_slice(&scale.to_le_bytes());
    }
    bytes
}
#[cfg(not(target_arch = "wasm32"))]
fn main() {
    for word in evaluate() {
        println!("{word}");
    }
}
#[cfg(target_arch = "wasm32")]
thread_local! {
    static RESULTS:Vec<u32>=evaluate();
}
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn length() -> usize {
    RESULTS.with(Vec::len)
}
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn word(i: usize) -> u32 {
    RESULTS.with(|rows| rows[i])
}

// Check every code and sign nibble against the original unscaled row.
// The compact selector carries seven sign bits plus a derived parity bit.
fn alphabet_words(bits: &mut Vec<u32>) {
    let codes = core::array::from_fn(|i| [i8::MIN, i8::MAX, 0, -1, 1, 37, -89, 94][i % 8]);
    let input = [Activation {
        codes: &codes,
        scale: 1.,
    }];
    let operand = symbols::Operand::new(&codes, 1.).unwrap();
    let mut events = vec![Visit::default(); visits(input.len()).unwrap()];
    for grid in [Grid::Indexed, Grid::Explicit] {
        let count = match grid {
            Grid::Indexed => 256,
            Grid::Explicit => 512,
        };
        let mut data = vec![0u8; grid.bytes() * count * symbols::RANKS];
        for (ordinal, block) in data.chunks_exact_mut(grid.bytes()).enumerate() {
            let code = ordinal / symbols::RANKS;
            let signs = (ordinal % symbols::RANKS) as u8;
            block[..2].copy_from_slice(&0x3c00u16.to_le_bytes());
            let (ids, aux) = block[2..].split_at_mut(LANES / 4);
            ids.fill(code as u8);
            match grid {
                Grid::Indexed => {
                    for (g, word) in aux.chunks_exact_mut(4).enumerate() {
                        let mut mask = 0u32;
                        for i in 0..4 {
                            mask |= (u32::from(signs) | (((i + g) as u32 & 7) << 4)) << (7 * i);
                        }
                        word.copy_from_slice(&(mask | ((signs as u32) << 28)).to_le_bytes());
                    }
                }
                Grid::Explicit => {
                    let (high, rest) = aux.split_at_mut(SUMS);
                    high.fill(if code >= 256 { u8::MAX } else { 0 });
                    let (masks, factors) = rest.split_at_mut(LANES / 8);
                    masks.fill(signs | ((signs ^ 15) << 4));
                    factors.fill(signs | (signs << 4));
                }
            }
        }
        let gate = Matrix { grid, bytes: &data };
        let selection = [Selected { gate, up: gate }];
        let schedule = Schedule::disclose(&input, &selection, &mut events).unwrap();
        for (row, block) in data.chunks_exact(grid.bytes()).enumerate() {
            let rank = symbols::Block::read(grid, block).unwrap();
            let n = rank.integer(&symbols::basis(grid), &operand);
            assert_eq!(schedule.check_integer(row, 0, n), Some(true));
            #[cfg(target_arch = "x86_64")]
            if let Some(kernel) = x86::Kernel::admit(grid) {
                assert_eq!(kernel.integer(&rank, &operand), n);
            }
            let mut out = [f32::NAN];
            packed_fold::fold(grid, block, &[core::slice::from_ref(&operand)], 0, &mut out)
                .unwrap();
            let expected = grid
                .normalize((rank.scale * operand.scale) * (n as f32))
                .unwrap();
            assert_eq!(out[0].to_bits(), expected.to_bits());
            bits.push(n as u32);
        }
    }
}

fn evaluate() -> Vec<u32> {
    let mut bits = Vec::new();
    check_admission::check();
    alphabet_words(&mut bits);
    // A coordinate reappears after an unrelated block with a different scale.
    let a = core::array::from_fn(|i| i as i8);
    let b = core::array::from_fn(|i| (i as i8).wrapping_neg());
    let inputs = [
        Activation {
            scale: 0.125,
            codes: &a,
        },
        Activation {
            scale: -0.5,
            codes: &b,
        },
        Activation {
            scale: -0.25,
            codes: &a,
        },
    ];
    for grids in [
        [Grid::Indexed, Grid::Explicit],
        [Grid::Explicit, Grid::Indexed],
        [Grid::Indexed, Grid::Indexed],
        [Grid::Explicit, Grid::Explicit],
    ] {
        let gate = matrix(grids[0], inputs.len(), 3);
        let mut up = matrix(grids[1], inputs.len(), 3);
        up[2] ^= u8::MAX;
        let gate = Matrix {
            grid: grids[0],
            bytes: &gate,
        };
        let up = Matrix {
            grid: grids[1],
            bytes: &up,
        };
        let route = [Selected { gate, up }, Selected { gate: up, up: gate }];
        let mut events = vec![Visit::default(); visits(inputs.len()).unwrap()];
        assert!(Schedule::disclose(&inputs, &route, &mut events[1..]).is_none());
        let schedule = Schedule::disclose(&inputs, &route, &mut events).unwrap();
        let mut scratch = vec![i16::MAX; schedule.slots()];
        let mut actual = vec![f32::NAN; schedule.outputs().unwrap()];
        let mut expected = actual.clone();
        schedule.direct(&mut expected).unwrap();
        let operands = inputs
            .each_ref()
            .map(|x| symbols::Operand::new(x.codes, x.scale).unwrap());
        for (leg, matrix) in [gate, up].iter().enumerate() {
            let key = Coordinate::new([leg as u8; 32], matrix.grid, inputs.len(), 3).unwrap();
            let leaf = symbols::Sealed::prepare(
                key,
                matrix.bytes,
                vec![symbols::Block::EMPTY; key.blocks()],
            )
            .unwrap();
            for (r, row) in leaf.blocks().chunks_exact(inputs.len()).enumerate() {
                let mut sum = 0f32;
                for (k, (block, x)) in row.iter().zip(&operands).enumerate() {
                    assert!(x.matches(inputs[k].codes));
                    let integer = block.integer(&symbols::basis(matrix.grid), x);
                    assert_eq!(schedule.check_integer(leg * 3 + r, k, integer), Some(true));
                    #[cfg(target_arch = "x86_64")]
                    if let Some(kernel) = x86::Kernel::admit(matrix.grid) {
                        assert_eq!(kernel.integer(block, x), integer);
                    }
                    sum += (block.scale * x.scale) * (integer as f32);
                    bits.push(integer as u32);
                }
                let value = matrix.grid.normalize(sum).unwrap();
                assert_eq!(value.to_bits(), expected[leg * 3 + r].to_bits());
                bits.push(value.to_bits());
            }
            #[cfg(target_arch = "x86_64")]
            if let Some(kernel) = x86::Kernel::admit(matrix.grid) {
                let mut acquired = vec![symbols::Block::EMPTY; key.blocks()];
                let mut produced = [f32::NAN; 6];
                assert!(kernel
                    .publish(
                        matrix.bytes,
                        &mut acquired[1..],
                        &[&operands, &operands],
                        &mut produced
                    )
                    .is_none());
                kernel
                    .publish(
                        matrix.bytes,
                        &mut acquired,
                        &[&operands, &operands],
                        &mut produced,
                    )
                    .unwrap();
                for (a, b) in acquired.iter().zip(leaf.blocks()) {
                    assert_eq!(a.ranks, b.ranks);
                    assert_eq!(a.factors, b.factors);
                    assert_eq!(a.scale.to_bits(), b.scale.to_bits());
                }
                for view in [
                    x86::View::Encoded(matrix.bytes),
                    x86::View::Resident(&acquired),
                    x86::View::Resident(leaf.blocks()),
                ] {
                    let mut out = [f32::NAN; 6];
                    kernel
                        .fold(view, &[&operands, &operands], 0, &mut out)
                        .unwrap();
                    assert_eq!(out.map(f32::to_bits), produced.map(f32::to_bits));
                    for (i, pair) in out.chunks_exact(2).enumerate() {
                        assert!(pair
                            .iter()
                            .all(|v| v.to_bits() == expected[leg * 3 + i].to_bits()));
                    }
                }
            }
        }
        let one = schedule.execute(&mut scratch, &mut actual).unwrap();
        let equal = |y: &[f32]| {
            y.iter()
                .zip(&expected)
                .all(|(l, r)| l.to_bits() == r.to_bits())
        };
        assert!(equal(&actual));
        let mut encoded = vec![IndexBlock::empty(); schedule.blocks().unwrap()];
        assert!(schedule.prepare(&mut encoded[1..]).is_none());
        let costs = || {
            [Quote {
                order: Traversal::Prepared,
                ticks: 1,
                competing_bytes: 0,
            }]
        };
        let bound = schedule.bytes_for(Traversal::Prepared).unwrap();
        assert!(schedule
            .dispatch(bound, costs(), &mut encoded[1..], &mut scratch, &mut actual)
            .is_none());
        assert!(schedule
            .dispatch(bound - 1, costs(), &mut encoded, &mut scratch, &mut actual)
            .is_none());
        let (order, ready) = schedule
            .dispatch(bound, costs(), &mut encoded, &mut scratch, &mut actual)
            .unwrap();
        assert_eq!(order, Traversal::Prepared);
        assert!(equal(&actual));
        assert!(
            ready.bytes_for(Traversal::Rows).unwrap()
                > schedule.bytes_for(Traversal::Rows).unwrap()
        );
        for order in [
            Traversal::Canonical,
            Traversal::Parallel,
            Traversal::Mirrored,
            Traversal::Prepared,
        ] {
            let size = ready.bytes_for(order).unwrap();
            let quote = || {
                [Quote {
                    order,
                    ticks: 1,
                    competing_bytes: 0,
                }]
            };
            assert!(ready.select(size - 1, quote()).is_none());
            assert_eq!(ready.select(size, quote()), Some(order));
            let mut count = 0;
            scratch.fill(i16::MIN);
            let work = ready
                .oriented(order, &mut scratch, &mut actual, |row, k, sum| {
                    assert_eq!(ready.check_integer(row, k, sum), Some(true));
                    count += 1;
                })
                .unwrap();
            assert_eq!(count, schedule.blocks().unwrap());
            assert_eq!(work.pairs, 0);
            assert!(equal(&actual));
            bits.extend(actual.iter().map(|v| v.to_bits()));
        }
        let mut more = vec![Visit::default(); visits(inputs.len()).unwrap()];
        assert!(ready.rebind(&inputs[1..], &mut more).is_none());
        let mut changed = [
            Activation {
                scale: 1.,
                codes: &b,
            },
            Activation {
                scale: 1.,
                codes: &a,
            },
            Activation {
                scale: 1.,
                codes: &b,
            },
        ];
        changed[1].scale = -0.0;
        let next = ready.rebind(&changed, &mut more).unwrap();
        let mut changed_ref = vec![0.; expected.len()];
        next.direct(&mut changed_ref).unwrap();
        // Adjacent prompt slots must not alias, even when a later slot
        // refers to an earlier operand. Exercise nonzero row offsets and
        // signed-zero scales on native and portable execution views.
        {
            let second = changed
                .each_ref()
                .map(|x| symbols::Operand::new(x.codes, x.scale).unwrap());
            let slots: [&[symbols::Operand]; 3] = [&second, &operands, &second];
            for (leg, matrix) in [gate, up].iter().enumerate() {
                let blocks = matrix.bytes.len() / matrix.grid.bytes();
                let rows = blocks / inputs.len();
                use check_admission::ordered::{Extent, Plan};
                let extent = Extent::new([leg as u8; 32], matrix.grid, inputs.len(), rows).unwrap();
                let plan = Plan::resolve(&slots).unwrap();
                assert!(Plan::resolve(&[&operands, &second[1..]]).is_none());
                let mut grant = vec![symbols::Block::EMPTY; blocks];
                let mut result = vec![f32::NAN; rows * slots.len()];
                assert!(plan
                    .publish(extent, matrix.bytes, &mut grant[1..], &mut result)
                    .is_none());
                let resident = plan
                    .publish(extent, matrix.bytes, &mut grant, &mut result)
                    .unwrap();
                assert_eq!(resident.key(), extent.key());
                let sealed = symbols::Sealed::prepare(
                    extent.key(),
                    matrix.bytes,
                    vec![symbols::Block::EMPTY; blocks],
                )
                .unwrap();
                let flat = Extent::new([leg as u8; 32], matrix.grid, blocks, 1).unwrap();
                assert!(flat.sealed(&sealed).is_none());
                assert!(plan
                    .fold(flat.encoded(matrix.bytes).unwrap(), 0, &mut result)
                    .is_none());
                let mut check = Vec::new();
                for i in 0..rows {
                    let j = leg * rows + i;
                    check.extend([changed_ref[j], expected[j], changed_ref[j]].map(f32::to_bits));
                }
                assert_eq!(
                    result.iter().copied().map(f32::to_bits).collect::<Vec<_>>(),
                    check
                );
                for (i, row) in result.chunks_exact_mut(slots.len()).enumerate().rev() {
                    packed_fold::fold(matrix.grid, matrix.bytes, &slots, i, row).unwrap();
                }
                assert_eq!(
                    result.iter().copied().map(f32::to_bits).collect::<Vec<_>>(),
                    check
                );
                assert!(
                    packed_fold::fold(matrix.grid, &matrix.bytes[1..], &slots, 0, &mut result)
                        .is_none()
                );
                assert!(packed_fold::fold(
                    matrix.grid,
                    matrix.bytes,
                    &slots,
                    usize::MAX,
                    &mut result
                )
                .is_none());
                assert!(
                    packed_fold::fold(matrix.grid, matrix.bytes, &slots, 0, &mut result[1..])
                        .is_none()
                );
                for v in [
                    extent.encoded(matrix.bytes).unwrap(),
                    extent.sealed(&sealed).unwrap(),
                    resident,
                ] {
                    for (i, row) in result.chunks_exact_mut(slots.len()).enumerate().rev() {
                        row.fill(f32::NAN);
                        plan.fold(v, i, row).unwrap();
                    }
                    assert_eq!(
                        result.iter().copied().map(f32::to_bits).collect::<Vec<_>>(),
                        check
                    );
                    assert!(plan.fold(v, 1, &mut result).is_none());
                    assert!(plan.fold(v, 0, &mut result[1..]).is_none());
                    bits.extend(result.iter().copied().map(f32::to_bits));
                }
                let revisit: [&[symbols::Operand]; 1] = [&operands];
                let rebound = Plan::resolve(&revisit).unwrap();
                rebound.fold(resident, 0, &mut result[..rows]).unwrap();
                for (i, v) in result[..rows].iter().enumerate() {
                    assert_eq!(v.to_bits(), expected[leg * rows + i].to_bits());
                    bits.push(v.to_bits());
                }
                #[cfg(target_arch = "x86_64")]
                if let Some(kernel) = x86::Kernel::admit(matrix.grid) {
                    let mut leaf = vec![symbols::Block::EMPTY; blocks];
                    let mut values = vec![f32::NAN; rows * slots.len()];
                    kernel
                        .publish(matrix.bytes, &mut leaf, &slots, &mut values)
                        .unwrap();
                    for (i, row) in values.chunks_exact(slots.len()).enumerate() {
                        let j = leg * rows + i;
                        assert_eq!(
                            row.iter().copied().map(f32::to_bits).collect::<Vec<_>>(),
                            [changed_ref[j], expected[j], changed_ref[j]].map(f32::to_bits)
                        );
                    }
                    for view in [x86::View::Encoded(matrix.bytes), x86::View::Resident(&leaf)] {
                        let mut out = vec![f32::NAN; values.len()];
                        for (i, part) in out.chunks_exact_mut(slots.len()).enumerate().rev() {
                            kernel.fold(view, &slots, i, part).unwrap();
                        }
                        assert!(out
                            .iter()
                            .zip(&values)
                            .all(|(v, w)| v.to_bits() == w.to_bits()));
                        assert!(kernel.fold(view, &slots, 1, &mut out).is_none());
                        assert!(kernel.fold(view, &slots, 0, &mut out[1..]).is_none());
                    }
                }
            }
        }
        next.evaluate(Traversal::Prepared, &mut scratch, &mut actual)
            .unwrap();
        assert!(actual
            .iter()
            .zip(&changed_ref)
            .all(|(a, b)| a.to_bits() == b.to_bits()));
        assert_ne!(expected, changed_ref);
        let bytes = schedule.bytes().unwrap();
        let quotes = || {
            [
                Quote {
                    order: Traversal::Rows,
                    ticks: 2,
                    competing_bytes: 0,
                },
                Quote {
                    order: Traversal::Activation,
                    ticks: 1,
                    competing_bytes: 0,
                },
            ]
        };
        assert!(schedule.select(bytes, []).is_none());
        assert!(schedule.select(0, quotes()).is_none());
        assert_eq!(schedule.select(bytes - 1, quotes()), Some(Traversal::Rows));
        assert!(schedule
            .select(
                bytes,
                [Quote {
                    order: Traversal::Activation,
                    ticks: 1,
                    competing_bytes: 1
                }]
            )
            .is_none());
        assert!(schedule
            .run(bytes, quotes(), &mut scratch[1..], &mut actual)
            .is_none());
        assert_eq!(
            schedule.run(bytes, quotes(), &mut scratch, &mut actual),
            Some(Traversal::Activation)
        );
        assert!(equal(&actual));
        bits.extend(actual.iter().map(|v| v.to_bits()));
        let n = inputs.len();
        let g = Coordinate::new([1; 32], gate.grid, n, 3).unwrap();
        let u = Coordinate::new([2; 32], up.grid, n, 3).unwrap();
        assert!(Coordinate::new([1; 32], gate.grid, usize::MAX, 3).is_none());
        let grant = |key: Coordinate| vec![IndexBlock::empty(); key.blocks()].into_boxed_slice();
        assert!(u.prepare(&up.bytes[1..], grant(u)).is_none());
        let first = g.prepare(gate.bytes, grant(g)).unwrap();
        let other = u.prepare(up.bytes, grant(u)).unwrap();
        let cold = u.encoded(up.bytes).unwrap();
        let mut fresh = up.bytes.to_vec();
        for block in fresh.chunks_exact_mut(up.grid.bytes()) {
            block[3] ^= u8::MAX;
        }
        let third = Coordinate::new([3; 32], up.grid, n, 3)
            .unwrap()
            .encoded(&fresh)
            .unwrap();
        let orders = [
            [first.view(), cold, other.view(), first.view()],
            [other.view(), first.view(), first.view(), third],
        ];
        let mut meta = vec![Visit::default(); visits(n).unwrap()];
        for (i, legs) in orders.iter().enumerate() {
            let x = if i == 0 { &inputs } else { &changed };
            let mut expected = expected.clone();
            if i != 0 {
                let changed_route = [
                    Selected { gate: up, up: gate },
                    Selected {
                        gate,
                        up: Matrix {
                            grid: up.grid,
                            bytes: &fresh,
                        },
                    },
                ];
                Schedule::disclose(x, &changed_route, &mut meta)
                    .unwrap()
                    .direct(&mut expected)
                    .unwrap();
            }
            assert!(Schedule::compose(x, &legs[..3], &mut meta).is_none());
            assert!(Schedule::compose(&x[1..], legs, &mut meta).is_none());
            let composed = Schedule::compose(x, legs, &mut meta).unwrap();
            let grant = composed.bytes().unwrap();
            assert_eq!(
                grant,
                schedule.bytes_for(Traversal::Mirrored).unwrap()
                    + size_of_val(legs)
                    + g.bytes()
                    + u.bytes()
            );
            assert!(composed.direct(&mut actual).is_none());
            assert!(composed
                .run(grant - 1, costs(), &mut scratch, &mut actual)
                .is_none());
            assert_eq!(
                composed.run(grant, costs(), &mut scratch, &mut actual),
                Some(Traversal::Prepared)
            );
            assert_eq!(
                expected.iter().map(|x| x.to_bits()).collect::<Vec<_>>(),
                actual.iter().map(|x| x.to_bits()).collect::<Vec<_>>()
            );
            bits.extend(actual.iter().map(|v| v.to_bits()));
            let scales = x.each_ref().map(|a| a.scale);
            for (leg, dst) in legs.iter().zip(actual.chunks_exact_mut(3)) {
                let grid = leg.key().grid();
                let columns = Columns::plan(grid, x, &mut more).unwrap();
                assert!(columns.matches(grid, x));
                assert!(!columns.matches(grid, if i == 0 { &changed } else { &inputs }));
                let mut table = vec![0; columns.slots().unwrap()];
                for (at, chunk) in table.chunks_mut(columns.width()).enumerate() {
                    columns.publish(at * columns.width(), chunk).unwrap();
                }
                for (start, part) in dst.chunks_mut(1).enumerate() {
                    columns.fold(&table, *leg, &scales, start, part).unwrap();
                }
                assert!(columns.fold(&table[1..], *leg, &scales, 0, dst).is_none());
            }
            assert!(actual
                .iter()
                .zip(&expected)
                .all(|(a, b)| a.to_bits() == b.to_bits()));
            bits.extend(actual.iter().map(|v| v.to_bits()));
        }
        let mut d = Demand {
            preparation: 7,
            transport: 3,
            last: 5,
            interval: None,
            next: None,
        };
        let remote = Demand { transport: 4, ..d };
        assert!(remote.compare(d, 6).unwrap().is_gt());
        d.touch(6).unwrap();
        assert!(remote.compare(d, 6).unwrap().is_lt());
        assert!(Demand {
            next: Some(8),
            ..remote
        }
        .compare(d, 6)
        .unwrap()
        .is_gt());
        assert!(d.touch(5).is_none());
        let costs = Economics {
            direct: 100,
            indexed: 80,
            prepared: 30,
            construction: 90,
        };
        let mut savings = Savings::default();
        assert_eq!(
            savings.resolve(costs, 0, false, 1, 10),
            Some(Choice::Indexed)
        );
        assert_eq!(
            savings.resolve(costs, 0, false, 12, 10),
            Some(Choice::Indexed)
        );
        assert_eq!(
            savings.resolve(costs, 0, false, 13, 10),
            Some(Choice::Prepare)
        );
        assert_eq!(
            savings.resolve(costs, 0, true, 14, 10),
            Some(Choice::Borrow)
        );
        assert_eq!(
            savings.resolve(costs, 100, false, 15, 10),
            Some(Choice::Direct)
        );
        assert!(savings.resolve(costs, 0, false, 14, 10).is_none());
        let plan = Columns::plan(
            gate.grid,
            &inputs,
            vec![Visit::default(); visits(n).unwrap()].into_boxed_slice(),
        )
        .unwrap();
        let mut table = vec![0; plan.slots().unwrap()];
        plan.publish(0, &mut table).unwrap();
        let mut interleaved = [f32::NAN; 6];
        for (col, sign) in [1., -1.].into_iter().enumerate() {
            plan.fold_column(
                &table,
                first.view(),
                &inputs.each_ref().map(|v| sign * v.scale),
                0,
                &mut interleaved,
                2,
                col,
            )
            .unwrap();
        }
        for (i, pair) in interleaved.chunks_exact(2).enumerate() {
            assert_eq!(pair[0].to_bits(), expected[i].to_bits());
            assert_eq!(pair[0], -pair[1]);
        }
        assert!(plan
            .fold_column(
                &table,
                first.view(),
                &inputs.each_ref().map(|v| v.scale),
                0,
                &mut interleaved,
                2,
                2
            )
            .is_none());
        let same = Schedule::disclose(&inputs, &route[..1], &mut events).unwrap();
        assert_eq!(one, same.execute(&mut scratch, &mut actual).unwrap());
    }
    bits
}
