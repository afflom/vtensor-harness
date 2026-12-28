//! Exercise identical raw, expanded and prepared views in varying orders.
#[path = "leaf-x86.rs"]
mod next;
#[path = "indexed.rs"]
mod prior;
#[allow(dead_code, unused_attributes)]
#[path = "disclosed.rs"]
mod product;
use product::{
    symbols::{Block, Operand},
    Grid, LANES,
};
use std::{hint::black_box, time::Instant};

fn check(grid: Grid, blocks: usize, rows: usize, width: usize) {
    let reference = prior::Kernel::admit(grid).unwrap();
    let kernel = next::Kernel::admit(grid).unwrap();
    let mut raw = vec![0; grid.bytes() * blocks * rows];
    let mut state = 0u32;
    let mut byte = || {
        state = state.wrapping_mul(1664525).wrapping_add(1013904223);
        (state >> 24) as u8
    };
    for (j, b) in raw.chunks_exact_mut(grid.bytes()).enumerate() {
        b[0..2].copy_from_slice(&[byte(), if j % 2 == 0 { 0x38 } else { 0xb4 }]);
        for c in &mut b[2..] {
            *c = byte();
        }
    }
    let x: Vec<Vec<_>> = (0..width)
        .map(|i| {
            (0..blocks)
                .map(|k| {
                    let codes = core::array::from_fn::<_, LANES, _>(|j| {
                        if i == 0 && k == 0 {
                            j as i8
                        } else {
                            byte() as i8
                        }
                    });
                    Operand::new(&codes, if k % 2 == 0 { 0.25 } else { -0.5 }).unwrap()
                })
                .collect()
        })
        .collect();
    let inputs: Vec<_> = x.iter().map(Vec::as_slice).collect();
    let mut prepared = vec![Block::EMPTY; rows * blocks];
    let mut expected = vec![0.; rows * width];
    reference
        .publish(&raw, &mut prepared, &inputs, &mut expected)
        .unwrap();
    let mut out = vec![0.; expected.len()];
    // Publishing and consuming a retained view must agree with the
    // separately staged original kernel, including actual multi-input rows.
    let mut published = vec![Block::EMPTY; rows * blocks];
    kernel
        .publish(&raw, &mut published, &inputs, &mut out)
        .unwrap();
    assert!(out
        .iter()
        .zip(&expected)
        .all(|(x, y)| x.to_bits() == y.to_bits()));
    reference
        .fold(prior::View::Resident(&published), &inputs, 0, &mut out)
        .unwrap();
    assert!(out
        .iter()
        .zip(&expected)
        .all(|(x, y)| x.to_bits() == y.to_bits()));
    let mut samples = [0; 3];
    for mode in [0, 1, 2, 2, 1, 0] {
        let begin = Instant::now();
        match mode {
            0 => reference.fold(prior::View::Encoded(black_box(&raw)), &inputs, 0, &mut out),
            1 => kernel.fold(next::View::Encoded(black_box(&raw)), &inputs, 0, &mut out),
            2 => kernel.fold(
                next::View::Resident(black_box(&prepared)),
                &inputs,
                0,
                &mut out,
            ),
            _ => unreachable!(),
        }
        .unwrap();
        samples[mode] += begin.elapsed().as_nanos();
        assert!(out
            .iter()
            .zip(&expected)
            .all(|(a, b)| a.to_bits() == b.to_bits()));
    }
    let start = rows / 2;
    kernel
        .fold(
            next::View::Encoded(&raw),
            &inputs,
            start,
            &mut out[..(rows - start) * width],
        )
        .unwrap();
    assert!(out
        .iter()
        .zip(&expected[start * width..])
        .all(|(a, b)| a.to_bits() == b.to_bits()));
    assert!(kernel
        .fold(next::View::Encoded(&raw[1..]), &inputs, 0, &mut out)
        .is_none());
    raw[..2].copy_from_slice(&0x7c00u16.to_le_bytes());
    assert!(kernel
        .fold(next::View::Encoded(&raw), &inputs, 0, &mut out)
        .is_none());
    println!("{grid:?} {rows} {blocks} {width} {samples:?}");
}
// A one-hot activation makes every signed coefficient observable
// independently. Cover all codes, signs, parity lanes and high bits.
fn exhaustive(grid: Grid) {
    use product::{packed::*, SUMS};
    let codes = match grid {
        Grid::Indexed => ENTRIES_PER_BANK,
        Grid::Explicit => 2 * ENTRIES_PER_BANK,
    };
    let masks = 1 << MASK_BITS;
    let rows = codes * masks;
    let mut raw = vec![0; rows * grid.bytes()];
    for (j, b) in raw.chunks_exact_mut(grid.bytes()).enumerate() {
        let code = j / masks;
        let sign = (j % masks) as u8;
        b[..2].copy_from_slice(&0x3c00u16.to_le_bytes());
        let (ids, aux) = b[2..].split_at_mut(SUMS * INDEX_COUNT);
        ids.fill(code as u8);
        match grid {
            Grid::Indexed => {
                for (g, dst) in aux.chunks_exact_mut(size_of::<u32>()).enumerate() {
                    let mut word = 0u32;
                    for lane in 0..SIGN_BYTES {
                        let selector = (g + lane) % (1 << (u8::BITS as usize - 1 - MASK_BITS));
                        let id = usize::from(sign) | (selector << MASK_BITS);
                        word |= (id as u32) << (lane * (u8::BITS as usize - 1));
                    }
                    dst.copy_from_slice(&word.to_le_bytes());
                }
            }
            Grid::Explicit => {
                let (high, rest) = aux.split_at_mut(SUMS);
                high.fill(if code >= ENTRIES_PER_BANK { u8::MAX } else { 0 });
                rest[..SUMS * SIGN_BYTES].fill(sign | (!sign << MASK_BITS));
            }
        }
    }
    let inputs: Vec<_> = (0..LANES)
        .map(|i| {
            let mut codes = [0i8; LANES];
            codes[i] = i8::MIN;
            [Operand::new(&codes, 1.).unwrap()]
        })
        .collect();
    let inputs: Vec<_> = inputs.iter().map(|s| s.as_slice()).collect();
    let mut expected = vec![0.; rows * LANES];
    let mut answer = vec![0.; rows * LANES];
    prior::Kernel::admit(grid)
        .unwrap()
        .fold(prior::View::Encoded(&raw), &inputs, 0, &mut expected)
        .unwrap();
    next::Kernel::admit(grid)
        .unwrap()
        .fold(next::View::Encoded(&raw), &inputs, 0, &mut answer)
        .unwrap();
    assert!(answer
        .iter()
        .zip(expected)
        .all(|(x, y)| x.to_bits() == y.to_bits()));
    println!("{grid:?} checked {}", answer.len());
}
fn main() {
    for grid in [Grid::Indexed, Grid::Explicit] {
        exhaustive(grid);
        for width in [1, 2, 8, 17] {
            for (rows, blocks) in [(512, 8), (2048, 2)] {
                check(grid, blocks, rows, width)
            }
        }
    }
}
