//! A disclosed dependency trace over verified checkpoint bytes. Each ordinal
//! supplies a new Q8 activation, independently of the expert or projection.
#![allow(dead_code, unused_attributes)]
mod continuity;
mod ordered;
#[path = "disclosed.rs"]
mod product;
#[cfg(target_arch = "x86_64")]
#[path = "leaf-x86.rs"]
mod x86;
#[cfg(target_arch = "wasm32")]
use super::Instant;
use continuity::{Binding, Choice, Cost, View};
use product::{
    symbols::{Block, Operand},
    Expert, Grid, LANES,
};
use std::hint::black_box;
#[cfg(not(target_arch = "wasm32"))]
use std::io::Read;
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let mut input = Vec::new();
    std::io::stdin().read_to_end(&mut input).unwrap();
    let mut args = std::env::args().skip(1).map(|v| v.parse().unwrap());
    println!(
        "{}",
        measure(&input, args.next().unwrap(), args.next().unwrap())
    );
}
fn digest(data: &mut &[u8]) -> [u8; 32] {
    data.split_off(..32).unwrap().try_into().unwrap()
}
fn number(data: &mut &[u8]) -> usize {
    u32::from_le_bytes(data.split_off(..4).unwrap().try_into().unwrap()) as usize
}
fn timed(f: impl FnOnce()) -> u64 {
    let start = Instant::now();
    f();
    start.elapsed().as_nanos().try_into().unwrap()
}
pub fn measure(mut data: &[u8], width: usize, stride: usize) -> String {
    let binding = Binding {
        checkpoint: digest(&mut data),
        basis: digest(&mut data),
        program: digest(&mut data),
    };
    assert_eq!(width % LANES, 0);
    let n = width / LANES;
    let rows = number(&mut data);
    let grid = [Grid::Indexed, Grid::Explicit]
        .into_iter()
        .find(|g| n * rows * g.bytes() == stride)
        .unwrap();
    assert_eq!(rows * n * grid.bytes(), stride);
    let mut expected = vec![0f32; rows];
    let mut seen = vec![0f32; rows];
    let mut records = Vec::new();
    let mut words = Vec::new();
    let mut avoided = 0usize;
    let mut direct = 0;
    let mut prepared = 0;
    let mut setup = 0;
    let mut fused = 0u64;
    let mut first_sealed = 0u64;
    let mut fused_out = vec![0f32; rows];
    let mut count = 0;
    while !data.is_empty() {
        let id = digest(&mut data);
        let view = View::new(binding, id, grid, n, rows).unwrap();
        let key = view.coordinate();
        let calls = number(&mut data);
        let consumers: Vec<_> = (0..calls).map(|_| number(&mut data)).collect();
        // The host has checked each payload against the exact catalog digest
        // before submitting this immutable batch. One backing grant per leaf.
        let raw = data.split_off(..stride).unwrap();
        let start = Instant::now();
        let mut ranks = vec![Block::EMPTY; key.blocks()];
        let mut storage = Some(&mut ranks[..]);
        let allocated = u64::try_from(start.elapsed().as_nanos()).unwrap();
        let begin = Instant::now();
        let baseline =
            product::symbols::Sealed::prepare(key, raw, vec![Block::EMPTY; key.blocks()]).unwrap();
        let build = u64::try_from(begin.elapsed().as_nanos()).unwrap();
        drop(black_box(baseline));
        let mut published = None;
        let mut initial = 0;
        let mut first = 0;
        let mut a = 0;
        let mut b = 0;
        for (visit, turn) in consumers.into_iter().enumerate() {
            let (codes, original) = {
                // Reproducible fixture data. This is not a runtime coefficient.
                let mut seed = (turn as u32) + 1;
                let codes: Vec<[i8; LANES]> = (0..n)
                    .map(|_| {
                        core::array::from_fn(|_| {
                            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                            (seed >> 24) as i8
                        })
                    })
                    .collect();
                let inputs: Vec<_> = codes
                    .iter()
                    .enumerate()
                    .map(|(i, x)| Operand::new(x, 1. / (turn + i + 1) as f32).unwrap())
                    .collect();
                (codes, inputs)
            };
            let inputs = &original;
            if let Some(grant) = storage.take() {
                let start = Instant::now();
                published = Some(
                    view.publish(raw, grant, &[inputs], &mut fused_out, |b, k, v| {
                        b == binding && k == key && std::ptr::eq(v, raw)
                    })
                    .unwrap(),
                );
                initial = allocated + u64::try_from(start.elapsed().as_nanos()).unwrap();
            }
            let leaf = published.as_ref().unwrap();
            let encoded = |out: &mut [f32]| {
                #[cfg(target_arch = "x86_64")]
                x86::Kernel::admit(grid)
                    .unwrap()
                    .fold(x86::View::Encoded(raw), &[inputs], 0, out)
                    .unwrap();
                #[cfg(target_arch = "wasm32")]
                for (y, row) in out.iter_mut().zip(raw.chunks_exact(n * grid.bytes())) {
                    let mut sum = 0.;
                    for ((w, x), c) in row
                        .chunks_exact(grid.bytes())
                        .zip(inputs.iter())
                        .zip(codes.iter())
                    {
                        let block = match grid {
                            Grid::Explicit => product::simd::Compact::read::<true>(w),
                            Grid::Indexed => product::simd::Compact::read::<false>(w),
                        }
                        .unwrap();
                        sum += block.term(x.scale, c);
                    }
                    *y = grid.normalize(sum).unwrap()
                }
            };
            let resident = |out: &mut [f32]| {
                leaf.apply(view, |v, k| v == binding && k == key, &[inputs], out)
                    .unwrap()
            };
            // Make the physical decision for this unseen operand using only prior
            // observations. Measure the other order independently as a control.
            if visit > 0 {
                let c = view
                    .admit(
                        stride + view.bytes(),
                        Cost {
                            finish_ns: a,
                            live_bytes: stride,
                        },
                        Cost {
                            finish_ns: b,
                            live_bytes: view.bytes(),
                        },
                    )
                    .unwrap();
                match c {
                    Choice::Retained => {
                        resident(&mut seen);
                        avoided += stride;
                    }
                    Choice::Encoded => encoded(&mut seen),
                }
                encoded(&mut expected);
                assert!(seen
                    .iter()
                    .zip(&expected)
                    .all(|(a, b)| a.to_bits() == b.to_bits()));
            }
            assert!(leaf
                .apply(view, |_, _| false, &[inputs], &mut seen)
                .is_none());
            let foreign = View::new(
                Binding {
                    basis: binding.checkpoint,
                    ..binding
                },
                id,
                grid,
                n,
                rows,
            )
            .unwrap();
            assert!(leaf
                .apply(foreign, |_, _| true, &[inputs], &mut seen)
                .is_none());
            if count % 2 == 0 {
                a += timed(|| encoded(black_box(&mut expected)));
                b += timed(|| resident(black_box(&mut seen)));
            } else {
                b += timed(|| resident(black_box(&mut seen)));
                a += timed(|| encoded(black_box(&mut expected)));
            }
            if visit == 0 {
                first = b;
                assert!(fused_out
                    .iter()
                    .zip(&expected)
                    .all(|(a, b)| a.to_bits() == b.to_bits()));
            }
            // Compare both measured outputs to the independent row decoder.
            for ((y, z), row) in expected
                .iter()
                .zip(&seen)
                .zip(raw.chunks_exact(n * grid.bytes()))
            {
                let mut sum = 0.;
                for ((w, x), c) in row
                    .chunks_exact(grid.bytes())
                    .zip(inputs.iter())
                    .zip(codes.iter())
                {
                    sum += Expert::prepare(grid, w).unwrap().term(x.scale, c);
                }
                let word = grid.normalize(sum).unwrap().to_bits();
                assert_eq!(y.to_bits(), word);
                assert_eq!(z.to_bits(), word);
                words.push(word);
            }
            count += 1;
        }
        let bytes = view.bytes();
        let grant = stride + bytes;
        let raw_price = Cost {
            finish_ns: a,
            live_bytes: stride,
        };
        let prepared_price = Cost {
            finish_ns: initial + (b - first),
            live_bytes: grant,
        };
        assert_eq!(
            view.admit(stride, raw_price, prepared_price),
            Some(Choice::Encoded)
        );
        let choice = view.admit(grant, raw_price, prepared_price).unwrap();
        records.push(format!(
            "[{calls},{build},{a},{b},{bytes},{initial},{first},{}]",
            u8::from(choice == Choice::Retained)
        ));
        direct += a;
        prepared += b;
        setup += build;
        fused += initial;
        first_sealed += first;
    }
    format!(
        r#"{{"encodedNs":{direct},"retainedNs":{prepared},"preparationNs":{setup},"firstAndPublishNs":{fused},"firstRetainedNs":{first_sealed},"requests":{count},"selectedPreparedSourceBytesAvoided":{avoided},"leaves":[{}],"words":{words:?}}}"#,
        records.join(",")
    )
}
