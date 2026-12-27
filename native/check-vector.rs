// Both generated files come from the same pinned vTensor interpreter.
use std::{hint::black_box, time::Instant};
#[derive(Debug)]
enum BackendError {
    InvalidTensor,
}
impl BackendError {
    fn overflow<T>(_: T) -> Self {
        Self::InvalidTensor
    }
}
mod prior {
    use super::*;
    include!("prior.rs");
    pub(super) fn run<const PROFILE: u64>(x: [f32; VECTOR], y: [f32; VECTOR]) -> [f32; VECTOR] {
        map_vector::<PROFILE>(x, y).unwrap()
    }
}
include!("fast.rs");

fn verify<const PROFILE: u64>(x: [f32; VECTOR], y: [f32; VECTOR]) {
    let a = prior::run::<PROFILE>(x, y);
    let b = map_vector::<PROFILE>(x, y).unwrap();
    assert_eq!(
        a.map(f32::to_bits),
        b.map(f32::to_bits),
        "{PROFILE} {x:?} {y:?}"
    );
}
fn main() {
    // Sweep every bfloat16 prefix in both signs including extrema and
    // adjacent binary32 words. Keep NaN payload propagation out of comparisons.
    let mut inputs = Vec::new();
    let mut checked = 0;
    for bits in 0..=u16::MAX {
        let f = f32::from_bits(u32::from(bits) << u16::BITS);
        if !f.is_finite() {
            continue;
        }
        let x = [f.next_down(), f, f.next_up(), -f];
        let y = [-f, 1., 0., -1.];
        verify::<0>(x, y);
        verify::<1>(x, y);
        checked += 2 * VECTOR;
        if f.abs() <= 1. {
            inputs.push((x, y));
        }
    }
    println!("{checked} activation words matched");
    for fast in [false, true, true, false] {
        let begin = Instant::now();
        for &(x, y) in &inputs {
            if fast {
                black_box(map_vector::<0>(x, y).unwrap());
            } else {
                black_box(prior::run::<0>(x, y));
            }
        }
        println!(
            "resolved={fast} {} vectors in {} ns",
            inputs.len(),
            begin.elapsed().as_nanos()
        );
    }
}
