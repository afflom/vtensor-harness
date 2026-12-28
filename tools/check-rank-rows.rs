//! Execute the exact signed-view ABI including the partial second strip.
#![no_std]
#![allow(dead_code, unused_attributes)]
mod ranks;
#[path = "disclosed.rs"]
mod rows;
use rows::{
    symbols::{Block, RANKS},
    Expert, Grid, LANES,
};
#[repr(C)]
#[derive(Clone, Copy)]
struct Activation {
    scale: f32,
    codes: [i8; LANES],
    sums: [i16; LANES / RANKS],
}
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}
#[no_mangle]
pub extern "C" fn check() -> usize {
    const COLUMNS: usize = size_of::<core::arch::wasm32::v128>() + 1;
    const BLOCKS: usize = 2;
    let mut count = 0;
    for grid in [Grid::Indexed, Grid::Explicit] {
        let stride = grid.bytes();
        let mut data = [0u8; BLOCKS * Grid::Explicit.bytes()];
        for seed in u8::MIN..=u8::MAX {
            let raw = &mut data[..stride * BLOCKS];
            for (k, w) in raw.chunks_exact_mut(stride).enumerate() {
                let scale = if k % 2 == 0 { 0x3a01u16 } else { 0xbc01 };
                w[..size_of::<u16>()].copy_from_slice(&scale.to_le_bytes());
                for (i, b) in w[2..].iter_mut().enumerate() {
                    *b = (i as u8).wrapping_add(seed).rotate_left(k as u32)
                }
            }
            let mut storage = [Block::EMPTY; BLOCKS];
            let original = data;
            for (turn, width) in [COLUMNS, 1, COLUMNS - 1, COLUMNS].into_iter().enumerate() {
                let x: [[Activation; BLOCKS]; COLUMNS] = core::array::from_fn(|j| {
                    core::array::from_fn(|i| Activation {
                        scale: 1. / ((turn + j + i + 1) as f32),
                        codes: core::array::from_fn(|k| (k + j + turn + i) as i8),
                        sums: [0; LANES / RANKS],
                    })
                });
                let inputs = x.each_ref().map(|a| a.as_ptr());
                let mut out = [f32::NAN; COLUMNS * 2];
                // Invalidate the source. Borrowing it after publication
                // cannot accidentally pass the bitwise comparison.
                let source = if turn == 0 {
                    data.as_ptr()
                } else {
                    data.fill(0);
                    core::ptr::null()
                };
                unsafe {
                    ranks::prism_rank_row(
                        LANES * BLOCKS,
                        stride,
                        source,
                        storage.as_mut_ptr(),
                        inputs.as_ptr(),
                        size_of::<Activation>(),
                        width,
                        out.as_mut_ptr(),
                        2,
                    )
                };
                for j in 0..width {
                    let mut sum = 0.;
                    for (a, bytes) in x[j].iter().zip(original.chunks_exact(stride)) {
                        sum += Expert::prepare(grid, bytes)
                            .unwrap()
                            .term(a.scale, &a.codes);
                    }
                    assert_eq!(grid.normalize(sum).unwrap().to_bits(), out[j * 2].to_bits());
                    assert!(out[j * 2 + 1].is_nan());
                    count += 1;
                }
            }
        }
    }
    count
}
