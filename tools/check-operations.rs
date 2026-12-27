//! Same fixture is executed by the native CPU and an emulated Cortex-M4.
//! Read inputs from the caller so no operation can be constant-folded.
#![cfg_attr(target_os = "none", no_std)]
#![cfg_attr(target_os = "none", no_main)]
extern crate disclosed;
use prism_products::{ops::Delta, provider::Operation, Expert, Grid, Q8, Q8_BYTES, Q8_WIDTH};

const WIDTH: usize = 7;
const CELLS: usize = WIDTH * WIDTH;
const LANES: usize = 3;
const INPUT: usize = CELLS + (2 * LANES + 2) * WIDTH;
const PROFILES: [Grid; 2] = [Grid::Indexed, Grid::Explicit];
// Two rows, two activation positions and both visit orders in each grid.
const ROWS: usize = 2;
const POSITIONS: usize = 2;
const VISITS: usize = 2;
const BLOCKS: usize = 2;
const PROJECTION: usize = ROWS * POSITIONS;
const OUTPUT: usize = CELLS + 4 * WIDTH + PROFILES.len() + 1 + PROFILES.len() * VISITS * PROJECTION;

fn evaluate(input: &[f32; INPUT], out: &mut [f32; OUTPUT]) -> Option<()> {
    let (prior, tail) = input.split_at(CELLS);
    let (values, tail) = tail.split_at(LANES * WIDTH);
    let (gates, tail) = tail.split_at(LANES * WIDTH);
    let (k, q) = tail.split_at(WIDTH);
    let (state, tail) = out.split_at_mut(CELLS);
    let (norm, tail) = tail.split_at_mut(WIDTH);
    let (mixed, tail) = tail.split_at_mut(WIDTH);
    let (first, tail) = tail.split_at_mut(WIDTH);
    let (second, tail) = tail.split_at_mut(WIDTH);
    let (products, folds) = tail.split_at_mut(PROFILES.len() + 1);
    state.copy_from_slice(prior);
    Operation::Rms {
        input: q,
        epsilon: f32::EPSILON,
        output: norm,
    }
    .run()?;
    Operation::Hyper {
        input: values,
        weights: gates,
        gated: true,
        scale: 0.5,
        output: mixed,
    }
    .run()?;
    let mut scratch = [0.0; WIDTH];
    for (log_decay, scores) in [(&gates[..1], first), (&gates[..WIDTH], second)] {
        Operation::Delta {
            step: Delta {
                key: k,
                value: mixed,
                log_decay,
                gain: 0.25,
            },
            state,
            scratch: &mut scratch,
            projection: Some((norm, scores)),
        }
        .run()?;
    }
    // Mix both signs and high code bits using the caller's binary32 input.
    // Both encodings use one binary16 scale at the start of a weight block.
    let code = |i: usize| input[i % INPUT].to_bits().rotate_left(i as u32) as u8;
    let scale = 0x3c00_u16; // binary16 one
    let mut block: [u8; Grid::Explicit.bytes()] = core::array::from_fn(code);
    block[..size_of::<u16>()].copy_from_slice(&scale.to_le_bytes());
    let activation: [i8; prism_products::LANES] = core::array::from_fn(|i| code(i + WIDTH) as i8);
    for (dst, profile) in products.iter_mut().zip(PROFILES) {
        let expert = Expert::prepare(profile, &block[..profile.bytes()])?;
        *dst = profile.normalize(expert.term(q[0], &activation))?;
    }
    let weight = Q8::prepare(&block[..Q8_BYTES])?;
    *products.last_mut()? = weight.term(scale, activation.first_chunk::<Q8_WIDTH>()?)?;

    use check_admission::ordered::{Extent, Plan};
    use disclosed::symbols::{Block, Operand};
    check_admission::check();
    let reversed = core::array::from_fn(|j| activation[activation.len() - 1 - j]);
    let slots = [
        [
            Operand::new(&activation, q[0])?,
            Operand::new(&reversed, q[1])?,
        ],
        [
            Operand::new(&reversed, q[2])?,
            Operand::new(&activation, q[3])?,
        ],
    ];
    let order: [&[Operand]; POSITIONS] = [&slots[0], &slots[1]];
    let swapped = [order[1], order[0]];
    let plan = Plan::resolve(&order)?;
    let next = Plan::resolve(&swapped)?;
    for (index, (profile, output)) in PROFILES
        .into_iter()
        .zip(folds.chunks_exact_mut(VISITS * PROJECTION))
        .enumerate()
    {
        let grid = match profile {
            Grid::Indexed => disclosed::Grid::Indexed,
            Grid::Explicit => disclosed::Grid::Explicit,
        };
        let mut data = [0u8; Grid::Explicit.bytes() * ROWS * BLOCKS];
        let bytes = &mut data[..profile.bytes() * ROWS * BLOCKS];
        for (i, b) in bytes.chunks_exact_mut(profile.bytes()).enumerate() {
            b.copy_from_slice(&block[..profile.bytes()]);
            b[size_of::<u16>()] ^= code(index + i);
        }
        // Synthetic fixture identities, distinct per grid.
        let id = core::array::from_fn(|j| code(j + index));
        let extent = Extent::new(id, grid, BLOCKS, ROWS)?;
        let mut grant = [Block::EMPTY; ROWS * BLOCKS];
        let (front, back) = output.split_at_mut(PROJECTION);
        let view = plan.publish(extent, bytes, &mut grant, front)?;
        next.fold(view, 0, back)?;
        let mut gathered = [0f32; PROJECTION];
        disclosed::packed_fold::fold(grid, bytes, &swapped, 0, &mut gathered)?;
        if !back
            .iter()
            .zip(gathered)
            .all(|(a, b)| a.to_bits() == b.to_bits())
        {
            return None;
        }
        for (i, row) in bytes.chunks_exact(BLOCKS * profile.bytes()).enumerate() {
            let mut sums = [0f32; POSITIONS];
            for (j, b) in row.chunks_exact(profile.bytes()).enumerate() {
                let direct = Expert::prepare(profile, b)?;
                let codes = [&activation, &reversed];
                for (k, sum) in sums.iter_mut().enumerate() {
                    *sum += direct.term(slots[k][j].scale, codes[k ^ j]);
                }
            }
            for (j, sum) in sums.into_iter().enumerate() {
                let expected = profile.normalize(sum)?.to_bits();
                if front[i * POSITIONS + j].to_bits() != expected
                    || back[i * POSITIONS + POSITIONS - 1 - j].to_bits() != expected
                {
                    return None;
                }
            }
        }
    }
    Some(())
}

#[cfg(target_os = "none")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    loop {
        core::hint::spin_loop()
    }
}

#[cfg(target_os = "none")]
#[no_mangle]
pub extern "C" fn evaluate_rows(input: &[f32; INPUT], output: &mut [f32; OUTPUT]) -> u32 {
    u32::from(evaluate(input, output).is_some())
}

#[cfg(not(target_os = "none"))]
fn main() {
    use std::io::Write;
    let seed = core::array::from_fn(|i| (i as f32).sin());
    let mut input = std::io::stdout().lock();
    let mut out = [0f32; OUTPUT];
    evaluate(&seed, &mut out).unwrap();
    for n in [INPUT, OUTPUT] {
        input.write_all(&(n as u32).to_le_bytes()).unwrap();
    }
    for x in seed.iter().chain(&out) {
        input.write_all(&x.to_le_bytes()).unwrap();
    }
}
