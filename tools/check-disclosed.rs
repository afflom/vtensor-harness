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
        let up = matrix(grids[1], inputs.len(), 3);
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
        let same = Schedule::disclose(&inputs, &route[..1], &mut events).unwrap();
        assert_eq!(one, same.execute(&mut scratch, &mut actual).unwrap());
    }
    bits
}
