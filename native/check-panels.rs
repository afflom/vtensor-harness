//! Compare both traversal orders with identical admitted codec implementations.
//! The independent codec oracles run in check-dense and check-projection.
#![allow(dead_code)]
use std::{hint::black_box, time::Instant};
use verdant_tensor::linear;
mod panels;
mod rows;
include!("exact.rs");
use rows::{Accumulator, Block, Encoding, Input, LANES, PARTS, Q8, Q8_WIDTH};

fn trial<B, W, S: Default + Clone>(
    name: &str,
    positions: usize,
    blocks: usize,
    bytes: usize,
    build: impl Fn(usize, usize) -> B,
    read: impl Fn(&[u8]) -> Option<W>,
    apply: impl Fn(&mut S, &W, &B),
    finish: impl Fn(&S) -> f32,
) {
    let height = 128;
    let mut raw = vec![0u8; height * bytes * blocks];
    for (j, b) in raw.chunks_exact_mut(bytes).enumerate() {
        for (i, c) in b.iter_mut().enumerate() {
            *c = (j * 71 + i * 31) as u8
        }
        // Finite F16 scales with alternating sign for all five encodings.
        b[1] = 0x38;
        b[3] = 0x36;
        b[bytes - 1] = 0xb4;
    }
    let slots: Vec<usize> = (0..positions).collect();
    let mut answer = vec![0f32; positions * height];
    let mut reference = Vec::new();
    let mut times = Vec::new();
    for grouped in [false, true, true, false] {
        let start = Instant::now();
        let transposed = grouped && positions > 1;
        let (a, b) = if transposed {
            (blocks, positions)
        } else {
            (positions, blocks)
        };
        let x: Vec<Vec<_>> = (0..a)
            .map(|i| {
                (0..b)
                    .map(|k| if transposed { build(k, i) } else { build(i, k) })
                    .collect()
            })
            .collect();
        let mut sums = vec![S::default(); positions];
        let slots = black_box(&slots);
        let x = black_box(&x);
        for (w, out) in raw
            .chunks_exact(blocks * bytes)
            .zip(answer.chunks_exact_mut(positions))
        {
            sums.fill(S::default());
            if grouped {
                panels::contract(w, bytes, x, slots, &mut sums, &read, &apply).unwrap();
            } else {
                for (k, block) in w.chunks_exact(bytes).enumerate() {
                    let weight = read(block).unwrap();
                    for (sum, &slot) in sums.iter_mut().zip(slots) {
                        apply(sum, &weight, &x[slot][k]);
                    }
                }
            }
            for (y, sum) in out.iter_mut().zip(&sums) {
                *y = finish(sum)
            }
        }
        times.push(start.elapsed().as_nanos());
        if reference.is_empty() {
            reference = answer.clone()
        }
        assert!(answer
            .iter()
            .zip(&reference)
            .all(|(a, b)| a.to_bits() == b.to_bits()));
        if transposed {
            let subset = [positions - 1, 0, positions / 2, 0];
            let mut result = vec![S::default(); subset.len()];
            let row = &raw[..bytes * blocks];
            panels::contract(row, bytes, x, &subset, &mut result, &read, &apply).unwrap();
            for (value, at) in result.iter().zip(subset) {
                assert_eq!(finish(value).to_bits(), reference[at].to_bits());
            }
            assert!(
                panels::contract(row, bytes, x, &[positions], &mut result[..1], &read, &apply)
                    .is_none()
            );
            assert!(
                panels::contract(&row[1..], bytes, x, &subset, &mut result, &read, &apply)
                    .is_none()
            );
            assert!(
                panels::contract(row, bytes, x, &subset, &mut result[..1], &read, &apply).is_none()
            );
        }
    }
    println!("panel {name} {height} {positions} {blocks} {times:?}")
}
fn main() {
    // Singleton generation, non-power-of-two tails, measured row trial and
    // OpenCode prefill geometry. No fixture dimension enters dispatch.
    for positions in [1, 17, 179, 2048] {
        let input = |i: usize, k: usize| {
            let codes = core::array::from_fn(|j| (i * 77 + k * 13 + j) as i8);
            let parts = codes.as_chunks::<{ LANES / PARTS }>().0;
            let sums = core::array::from_fn(|j| parts[j].iter().copied().map(i16::from).sum());
            Input::new(0.125, &codes, sums)
        };
        for (name, kind) in [
            ("Q4_K", Encoding::AffineFour),
            ("Q5_K", Encoding::AffineFive),
            ("Q6_K", Encoding::SignedSix),
        ] {
            trial(
                name,
                positions,
                2048 / LANES,
                kind.bytes(),
                input,
                |b| Block::prepare(kind, b),
                Accumulator::apply,
                |s| s.finish().unwrap(),
            );
        }
        for (name, bytes, read) in [
            (
                "Q8_0",
                rows::Q8_BYTES,
                Q8::prepare as fn(&[u8]) -> Option<Q8>,
            ),
            ("IQ4_NL", rows::IQ4_BYTES, Q8::nonlinear),
        ] {
            trial(
                name,
                positions,
                2048 / Q8_WIDTH,
                bytes,
                |i, k| {
                    (
                        0.125,
                        core::array::from_fn::<_, Q8_WIDTH, _>(|j| (i * 77 + k * 13 + j) as i8),
                    )
                },
                read,
                |s: &mut f32, w, x| *s += w.product(x.0, &x.1),
                |s| *s,
            );
        }
    }
}
