//! Same fixture is executed by the native CPU and an emulated Cortex-M4.
//! Read inputs from the caller so no operation can be constant-folded.
#![cfg_attr(target_os = "none", no_std)]
#![cfg_attr(target_os = "none", no_main)]
use prism_products::{ops::Delta, provider::Operation};

const WIDTH: usize = 7;
const CELLS: usize = WIDTH * WIDTH;
const LANES: usize = 3;
const INPUT: usize = CELLS + (2 * LANES + 2) * WIDTH;
const OUTPUT: usize = CELLS + 4 * WIDTH;

fn evaluate(input: &[f32; INPUT], out: &mut [f32; OUTPUT]) -> Option<()> {
    let (prior, tail) = input.split_at(CELLS);
    let (values, tail) = tail.split_at(LANES * WIDTH);
    let (gates, tail) = tail.split_at(LANES * WIDTH);
    let (k, q) = tail.split_at(WIDTH);
    let (state, tail) = out.split_at_mut(CELLS);
    let (norm, tail) = tail.split_at_mut(WIDTH);
    let (mixed, tail) = tail.split_at_mut(WIDTH);
    let (first, second) = tail.split_at_mut(WIDTH);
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
