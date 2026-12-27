// Compiled in the disposable build tree. The two reference encoders are
// extracted from the unmodified, revision-pinned Verdant checkout.
#![allow(dead_code)]
use verdant_tensor::{linear, scalars, TensorComputeError};
#[path = "original-grouped.rs"]
mod grouped;
use linear::{convert_float_storage, SymmetricQ8Block};
include!("original-symmetric.rs");
#[path = "lowered/ops.rs"]
mod lowered;
#[path = "original/ops.rs"]
mod original;

fn check(x: &[f32; linear::Q8_LANES]) {
    let a = grouped::encode_grouped_q8_block(x)
        .ok()
        .map(|b| (b.scale.to_bits(), b.codes, b.sums));
    let b = linear::encode_grouped_q8_block(x)
        .ok()
        .map(|b| (b.scale.to_bits(), b.codes, b.sums));
    assert_eq!(a, b);
    for block in x.as_chunks::<{ u32::BITS as usize }>().0 {
        assert_eq!(
            encode_q8_with_scale(block).ok().map(|(y, _)| y),
            linear::encode_symmetric_q8_block(block).ok()
        );
    }
}

fn main() {
    for value in [
        0.,
        -0.,
        f32::INFINITY,
        f32::NAN,
        f32::MAX,
        f32::MIN_POSITIVE,
        f32::from_bits(1),
    ] {
        check(&[value; linear::Q8_LANES]);
    }
    for i in i8::MIN..i8::MAX {
        let t = f32::from(i) + 0.5;
        for y in [t.next_down(), t, t.next_up()] {
            check(&core::array::from_fn(|j| match j % (u32::BITS as usize) {
                0 => -(i8::MAX as f32),
                1 => i8::MAX as f32,
                _ => y,
            }));
        }
    }
    let mut state = 1u32;
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state
    };
    for n in 1..=linear::Q8_LANES {
        let a: [f32; linear::Q8_LANES] = core::array::from_fn(|_| (next() as i32) as f32);
        check(&a);
        let b: Vec<f32> = (0..n).map(|_| f32::from_bits(next())).collect();
        let compare = |a: &[f32], b: &[f32]| {
            assert_eq!(
                original::contract(a, b).map(f32::to_bits),
                lowered::contract(a, b).map(f32::to_bits)
            )
        };
        compare(&a[..n], &b);
        compare(&b, &b);
        let mut c = b.clone();
        c.extend(b.iter().map(|v| -v));
        c.push(f32::from_bits(1));
        compare(&c, &vec![1.; c.len()]);
    }
    println!("Matched both original Q8 encoders and exact contractions across ties, extremes, carries and cancellation");
}
