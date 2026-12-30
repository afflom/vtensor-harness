#![allow(dead_code,unused_parens)]
mod baseline;
mod revised;

fn main() {
    let mut counts = [0usize; 2];
    let mut seed = 1u32;
    let mut sample = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed
    };
    for n in [0, 1, 2, 7, 31, 64, 129, 257] {
        for raw in [false, true] {
            for _ in 0..128 {
                let mut values = || (0..n).map(|_| {
                    let x = sample();
                    if raw { f32::from_bits(x) } else { (x as i32 as f32) / i32::MAX as f32 }
                }).collect::<Vec<_>>();
                let x = values();
                let w = values();
                for eps in [0.0, f32::EPSILON, -1.0, f32::NAN] {
                    let mut a = Vec::new();
                    let mut b = Vec::new();
                    let read = |i:usize| x.get(i).copied();
                    let left = baseline::rms(n, eps, read, |i,v| Some(a.push((i, v.to_bits()))));
                    let right = revised::rms(n, eps, read, |i,v| Some(b.push((i, v.to_bits()))));
                    assert_eq!((left, a), (right, b));
                    counts[0] += 1;
                }
                for gated in [false, true] {
                    let pair = |i:usize| Some((x[i], w[i]));
                    let left = baseline::hyper(n, gated, 0.25, pair);
                    let right = revised::hyper(n, gated, 0.25, pair);
                    assert_eq!(left.map(f32::to_bits), right.map(f32::to_bits));
                    counts[1] += 1;
                }
            }
        }
    }
    println!("{{\"normalizations\":{},\"connections\":{}}}", counts[0], counts[1]);
}
