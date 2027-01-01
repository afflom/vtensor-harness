// Isolate a score fragment, with the released query representation of each
// host as control. The driver tests both orders using the very same data.
#![allow(dead_code, unused_parens, unused_imports)]
#[path = "candidate/ops.rs"]
mod new;
#[path = "control/ops.rs"]
mod old;
use std::hint::black_box;

struct Input {
    h: usize,
    d: usize,
    q: Vec<f32>,
    k: Vec<f32>,
    w: Vec<f32>,
    mask: Vec<f32>,
}
impl Input {
    fn new(d: usize, h: usize, n: usize) -> Self {
        let sample = |m: usize, phase: f32| {
            (0..m)
                .map(|i| ((i as f32) + phase).sin() / (d as f32).sqrt())
                .collect()
        };
        Self {
            h,
            d,
            q: sample(d * h, 1.0),
            k: sample(d * n, 0.0),
            w: vec![1.0 / (d as f32).sqrt(); h],
            mask: vec![0.; n],
        }
    }
}
fn current(x: &Input, out: &mut [f32]) -> Option<()> {
    use old::{
        contract,
        radix::{reduce, Factor},
    };
    // Linux decodes the mask into the output interval before validating Q.
    #[cfg(not(target_arch = "wasm32"))]
    out.copy_from_slice(&x.mask);
    let mut dots = vec![0.; x.h];
    #[cfg(not(target_arch = "wasm32"))]
    let mut q = vec![Factor::default(); x.q.len()];
    #[cfg(not(target_arch = "wasm32"))]
    if x.mask.iter().any(|&v| v != f32::NEG_INFINITY) {
        for (dst, &src) in q.iter_mut().zip(&x.q) {
            *dst = Factor::new(src)?;
        }
    }
    for ((slot, k), &mask) in out.iter_mut().zip(x.k.chunks_exact(x.d)).zip(&x.mask) {
        if mask == f32::NEG_INFINITY {
            *slot = mask;
            continue;
        }
        #[cfg(not(target_arch = "wasm32"))]
        for (dot, row) in dots.iter_mut().zip(q.chunks_exact(x.d)) {
            *dot = reduce(k, row, Some)?.max(0.);
        }
        #[cfg(target_arch = "wasm32")]
        for (dot, row) in dots.iter_mut().zip(x.q.chunks_exact(x.d)) {
            let v = contract(row, k)?;
            *dot = if v > 0. { v } else { 0. };
        }
        *slot = contract(&x.w, &dots)? + mask;
    }
    Some(())
}
fn candidate(x: &Input, out: &mut [f32]) -> Option<()> {
    use new::{contract, prepare_view, prepared_pair, radix::Factor};
    // Linux decodes the mask into the output interval before validating Q.
    #[cfg(not(target_arch = "wasm32"))]
    out.copy_from_slice(&x.mask);
    let mut dots = vec![0.; x.h];
    let mut views = vec![Factor::default(); x.q.len() + x.d];
    let (q, key) = views.split_at_mut(x.q.len());
    #[cfg(not(target_arch = "wasm32"))]
    if x.mask.iter().any(|&v| v != f32::NEG_INFINITY) {
        prepare_view(&x.q, q)?;
    }
    #[cfg(target_arch = "wasm32")]
    let mut ready = false;
    for ((slot, k), &mask) in out.iter_mut().zip(x.k.chunks_exact(x.d)).zip(&x.mask) {
        if mask == f32::NEG_INFINITY {
            *slot = mask;
            continue;
        }
        #[cfg(target_arch = "wasm32")]
        if !ready {
            prepare_view(&x.q, q)?;
            ready = true;
        }
        prepare_view(k, key)?;
        for (dot, row) in dots.iter_mut().zip(q.chunks_exact(x.d)) {
            #[cfg(not(target_arch = "wasm32"))]
            {
                *dot = prepared_pair(key, row)?.max(0.);
            }
            #[cfg(target_arch = "wasm32")]
            {
                let v = prepared_pair(row, key)?;
                *dot = if v > 0. { v } else { 0. };
            }
        }
        *slot = contract(&x.w, &dots)? + mask;
    }
    Some(())
}
fn check(x: &Input) {
    let mut a = vec![f32::from_bits(u32::MAX); x.mask.len()];
    let mut b = a.clone();
    assert_eq!(current(x, &mut a), candidate(x, &mut b));
    for (l, r) in a.iter().zip(b) {
        assert_eq!(l.to_bits(), r.to_bits());
    }
}
#[no_mangle]
pub extern "C" fn boundaries(d: usize, h: usize) {
    let mut x = Input::new(d, h, h + 1);
    check(&x);
    x.mask[0] = f32::NEG_INFINITY;
    x.k[0] = f32::NAN;
    check(&x);
    for v in [
        f32::NAN,
        f32::INFINITY,
        f32::NEG_INFINITY,
        -0.,
        f32::from_bits(1),
        -f32::MAX,
    ] {
        *x.k.last_mut().unwrap() = v;
        check(&x);
        let mut fault = Input::new(d, h, h + 1);
        *fault.q.last_mut().unwrap() = v;
        check(&fault);
        fault.mask.fill(f32::NEG_INFINITY);
        check(&fault);
        *fault.mask.last_mut().unwrap() = 0.;
        check(&fault);
    }
    let mut factors = vec![new::radix::Factor::default(); d];
    assert!(new::prepare_view(&[], &mut factors).is_none());
    assert!(new::prepared_pair(&factors, &factors[1..]).is_none());
}
#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn now() -> f64;
}
#[no_mangle]
pub extern "C" fn trial(d: usize, h: usize, n: usize, r: usize, reversed: bool) {
    let x = Input::new(d, h, n);
    let mut a = vec![0.; n];
    let mut b = a.clone();
    let mut elapsed = [0.; 2];
    for i in if reversed { [1, 0] } else { [0, 1] } {
        #[cfg(not(target_arch = "wasm32"))]
        let t = std::time::Instant::now();
        #[cfg(target_arch = "wasm32")]
        let t = unsafe { now() };
        for _ in 0..r {
            if i == 0 {
                current(black_box(&x), black_box(&mut a)).unwrap();
            } else {
                candidate(black_box(&x), black_box(&mut b)).unwrap();
            }
        }
        #[cfg(not(target_arch = "wasm32"))]
        {
            elapsed[i] = t.elapsed().as_nanos() as f64;
        }
        #[cfg(target_arch = "wasm32")]
        {
            elapsed[i] = unsafe { now() } - t;
        }
    }
    for (l, r) in a.iter().zip(b) {
        assert_eq!(l.to_bits(), r.to_bits());
    }
    #[cfg(not(target_arch = "wasm32"))]
    println!("{} {}", elapsed[0], elapsed[1]);
    #[cfg(target_arch = "wasm32")]
    unsafe {
        record(elapsed[0], elapsed[1]);
    }
}
#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn record(left: f64, right: f64);
}
#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let args = std::env::args()
        .skip(1)
        .map(|s| s.parse::<usize>().unwrap())
        .collect::<Vec<_>>();
    let [d, h, n, r] = args[..] else { panic!() };
    boundaries(d, h);
    for reverse in [false, true, true, false] {
        trial(d, h, n, r, reverse);
    }
}
