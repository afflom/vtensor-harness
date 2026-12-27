use disclosed::*;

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

fn evaluate() -> Vec<u32> {
    let mut bits = Vec::new();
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
