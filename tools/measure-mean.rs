//! Measure the pinned and production implementations in one process.
//! Compile alongside the unmodified weighted_mean.rs as original.rs.
use std::{hint::black_box, time::Instant};
use verdant_tensor::{
    linear::{evaluate_f32_scalar, exponential_f32, WeightedMeanF32},
    scalars, TensorComputeError,
};
mod original;

fn cpu_ns() -> u128 {
    let mut t = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    // SAFETY: this Linux thread owns a full writable timespec.
    assert_eq!(
        unsafe { libc::clock_gettime(libc::CLOCK_THREAD_CPUTIME_ID, &mut t) },
        0
    );
    std::time::Duration::new(t.tv_sec.try_into().unwrap(), t.tv_nsec.try_into().unwrap()).as_nanos()
}

fn main() {
    let mut args = std::env::args()
        .skip(1)
        .map(|x| x.parse::<usize>().unwrap());
    let width = args.next().unwrap();
    let length = args.next().unwrap();
    assert!(width > 0 && length > 0 && args.next().is_none());
    let mut state = 17u32;
    let mut sample = || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state as i32 as f32 / i32::MAX as f32
    };
    let rows = (0..length)
        .map(|_| (sample(), (0..width).map(|_| sample()).collect::<Vec<_>>()))
        .collect::<Vec<_>>();
    macro_rules! measure {
        ($name:literal,$ty:ty)=>{{
            let now=Instant::now();
            let start=cpu_ns();
            let mut mean=<$ty>::new(width);
            for (score,row) in black_box(&rows) {
                mean.push(*score,Some(row)).unwrap();
            }
            let result=black_box(mean.finish().unwrap());
            let cpu=cpu_ns()-start;
            let wall=now.elapsed().as_nanos();
            println!("{{\"arm\":\"{}\",\"width\":{width},\"visits\":{length},\"cpuNs\":{cpu},\"elapsedNs\":{wall}}}",$name);
            result.into_iter().map(f32::to_bits).collect::<Vec<_>>()
        }}
    }
    let reference = measure!("reference", original::WeightedMeanF32);
    assert_eq!(reference, measure!("shared", WeightedMeanF32));
    assert_eq!(reference, measure!("shared", WeightedMeanF32));
    assert_eq!(reference, measure!("reference", original::WeightedMeanF32));
}
