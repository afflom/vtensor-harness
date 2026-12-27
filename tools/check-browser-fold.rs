//! Execute the real SIMD128 contraction against the existing independent row
//! decoder, including negative scales, -128, both banks and all sign patterns.
#![no_std]
#![allow(dead_code, unused_attributes)]
#[path = "disclosed.rs"]
mod rows;
use rows::{simd::Compact, Expert, Grid, LANES};

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

fn compare<const HIGH: bool>(grid: Grid) -> usize {
    let mut bytes = [0; Grid::Explicit.bytes()];
    let block = &mut bytes[..grid.bytes()];
    let mut checked = 0;
    let mut a = 0f32;
    let mut b = 0f32;
    for sign in u8::MIN..=u8::MAX {
        for code in u8::MIN..=u8::MAX {
            // Cycle all 256 codes against every pair of explicit sign masks.
            // Rotate positions and alternate banks without changing the grid.
            let scale = if code & 1 == 0 { 0x3a01u16 } else { 0xba01 };
            block[..2].copy_from_slice(&scale.to_le_bytes());
            let (codes, aux) = block[2..].split_at_mut(LANES / core::mem::size_of::<i32>());
            for (i, x) in codes.iter_mut().enumerate() {
                *x = code.wrapping_add(i as u8);
            }
            for (i, x) in aux.iter_mut().enumerate() {
                *x = sign.wrapping_add(i as u8);
            }
            let direct = Expert::prepare(grid, block).unwrap();
            let compact = Compact::read::<HIGH>(block).unwrap();
            let x = core::array::from_fn(|i| (i as u8).wrapping_sub(code) as i8);
            let d = f32::from_bits(0x3c01ab01);
            let y = direct.term(d, &x);
            let z = compact.term(d, &x);
            assert_eq!(y.to_bits(), z.to_bits());
            a += y;
            b += z;
            assert_eq!(
                grid.normalize(a).unwrap().to_bits(),
                grid.normalize(b).unwrap().to_bits()
            );
            checked += 1;
        }
    }
    checked
}

#[no_mangle]
pub extern "C" fn check() -> usize {
    compare::<true>(Grid::Explicit) + compare::<false>(Grid::Indexed)
}
