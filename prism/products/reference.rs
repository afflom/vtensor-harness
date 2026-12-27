// Independent reference arithmetic, linked only into the verification tool.
mod ops;
mod rows;
fn verify_operations() {
    for high in 0..=u16::MAX {
        for low in [0u16, high.reverse_bits(), u16::MAX] {
            let x = f32::from_bits((u32::from(high) << u16::BITS) | u32::from(low));
            if !x.is_finite() {
                continue;
            }
            assert_eq!(
                ops::exponential(x).unwrap().to_bits(),
                linear::exponential_f32(x).unwrap().to_bits(),
                "exp {x}"
            );
            assert_eq!(
                ops::sigmoid(x).unwrap().to_bits(),
                linear::sigmoid_f32(x).unwrap().to_bits(),
                "sigmoid {x}"
            );
        }
    }
    let tiny = f32::from_bits(1);
    for (a, b) in [
        (
            vec![f32::MAX, tiny, -f32::MAX],
            vec![f32::MAX, 1.0, f32::MAX],
        ),
        (vec![tiny], vec![0.5]),
        (vec![-tiny], vec![0.5]),
        (vec![1.0, f32::EPSILON, tiny], vec![1.0, 0.5, tiny]),
        (vec![f32::MIN_POSITIVE, -tiny], vec![1.0, 0.5]),
    ] {
        let mut expected = [0.0];
        linear::multiply_matrix_rows_f32(1, a.len(), 1, &a, &b, &mut expected).unwrap();
        assert_eq!(
            ops::contract(&a, &b).unwrap().to_bits(),
            expected[0].to_bits(),
            "{a:?} {b:?}"
        );
    }
    for n in [1, 2, 3, 7, 17, 32, 65, 128] {
        let seq = |len, seed| {
            (0..len)
                .map(|i| ((i + seed) as f32).sin())
                .collect::<Vec<_>>()
        };
        let q = seq(n, 1);
        let k = seq(n, 2);
        let v = seq(n, 3);
        let mut rms = vec![0.0; n];
        ops::rms(
            n,
            f32::EPSILON,
            |i| Some(q[i]),
            |i, x| {
                rms[i] = x;
                Some(())
            },
        )
        .unwrap();
        let sum = q.iter().map(|&x| f64::from(x * x)).sum::<f64>();
        let scale = 1.0 / ((sum / n as f64) as f32 + f32::EPSILON).sqrt();
        assert_eq!(rms, q.iter().map(|x| x * scale).collect::<Vec<_>>());
        for gated in [false, true] {
            let expected = q.iter().zip(&k).fold(0.0, |s, (&x, &w)| {
                s + x * if gated {
                    linear::sigmoid_f32(w).unwrap()
                } else {
                    w
                }
            });
            assert_eq!(
                ops::hyper(n, gated, scale, |i| Some((q[i], k[i])))
                    .unwrap()
                    .to_bits(),
                (scale * expected).to_bits()
            );
        }
        for gates in [1, n] {
            let mut state = seq(n * n, 4);
            let mut original = state.clone();
            let mut scores = vec![0.0; n];
            let mut expected = scores.clone();
            let mut scratch = vec![0.0; n * n + 2 * n];
            for t in 0..3 {
                let g = seq(gates, t);
                let gain = 0.25;
                linear::gated_delta_step_f32(
                    linear::GatedDeltaInput {
                        query: &q,
                        key: &k,
                        value: &v,
                        log_decay: &g,
                        gain,
                    },
                    &mut original,
                    &mut expected,
                    &mut scratch,
                )
                .unwrap();
                let delta = || ops::Delta {
                    key: &k,
                    value: &v,
                    log_decay: &g,
                    gain,
                };
                let mut replay = state.clone();
                ops::delta(delta(), &mut replay, &mut scratch[..gates], None).unwrap();
                ops::delta(
                    delta(),
                    &mut state,
                    &mut scratch[..gates],
                    Some((&q, &mut scores)),
                )
                .unwrap();
                for (a, b) in state
                    .iter()
                    .chain(&scores)
                    .chain(&replay)
                    .zip(original.iter().chain(&expected).chain(&original))
                {
                    assert_eq!(
                        a.to_bits(),
                        b.to_bits(),
                        "width {n}, gates {gates}, step {t}"
                    );
                }
            }
        }
    }
    println!("Delta state, projections, replay, RMS, HC and gate arithmetic matched");
}
use rows::{Accumulator, Block, Encoding, LANES, ORDERED};
use verdant_tensor::linear::{self, GroupedWeightEncoding as V};

fn main() {
    verify_operations();
    use linear::CodebookEncoding::{FourLaneExplicitSigns, FourLaneIndexedSigns};
    for (profile, kind) in [
        (rows::Grid::Indexed, FourLaneIndexedSigns),
        (rows::Grid::Explicit, FourLaneExplicitSigns),
    ] {
        let mut data = vec![0; profile.bytes() * 3];
        for seed in u8::MIN..=u8::MAX {
            let mut sum = 0.0;
            let mut activations = Vec::new();
            for (i, block) in data.chunks_exact_mut(profile.bytes()).enumerate() {
                for (j, b) in block.iter_mut().enumerate() {
                    *b = seed.wrapping_add((j + i) as u8).rotate_left((j % 8) as u32);
                }
                block[1] = if i == 0 { 0 } else { 0xbc };
                let x: [f32; LANES] =
                    core::array::from_fn(|j| seed.wrapping_sub((j + i) as u8) as i8 as f32);
                let a = linear::encode_grouped_q8_block(&x).unwrap();
                let w = rows::Expert::prepare(profile, block).unwrap();
                let term = w.term(a.scale, &a.codes);
                let lookup = rows::Substitution::prepare(profile,block).unwrap();
                assert_eq!(term.to_bits(),lookup.term(a.scale,&a.codes).to_bits());
                sum += term;
                activations.push(a);
            }
            let expected =
                linear::dot_grouped_weight_row(&data, &activations, V::Codebook(kind)).unwrap();
            assert_eq!(
                profile.normalize(sum).unwrap().to_bits(),
                expected.to_bits(),
                "{profile:?} seed {seed}"
            );
        }
        println!("{profile:?} matches Verdant");
    }
    for seed in u8::MIN..=u8::MAX {
        let mut weights = vec![0; rows::Q8_BYTES * 3];
        let mut inputs = Vec::new();
        let mut sum = 0.0;
        for (i, w) in weights.chunks_exact_mut(rows::Q8_BYTES).enumerate() {
            for (j, b) in w.iter_mut().enumerate() {
                *b = seed.wrapping_add((j + i) as u8);
            }
            w[1] = if i == 0 { 0 } else { 0xbc };
            let x: [f32; rows::Q8_WIDTH] = core::array::from_fn(|j| (j as f32 - seed as f32).cos());
            let a = linear::encode_symmetric_q8_block(&x).unwrap();
            sum += rows::Q8::prepare(w)
                .unwrap()
                .term(a.scale, &a.codes)
                .unwrap();
            inputs.push(a);
        }
        assert_eq!(
            sum.to_bits(),
            linear::dot_symmetric_q8_row(&weights, &inputs)
                .unwrap()
                .to_bits()
        );
    }
    println!("Q8_0 matches Verdant");
    // All binary16 inputs, including both zero signs and every subnormal.
    for word in u16::MIN..=u16::MAX {
        let encoded = linear::convert_float_storage(1, 0, u64::from(word))
            .unwrap()
            .unwrap();
        let reference = f32::from_bits(encoded as u32);
        let got = rows::half(&word.to_le_bytes());
        assert_eq!(
            got.map(f32::to_bits),
            reference.is_finite().then_some(reference.to_bits())
        );
    }

    // Every byte at each position, both signs, shifted groups, distinct
    // activations, and multiple consecutive blocks. No shared row decoder.
    for (kind, reference) in [
        (Encoding::AffineFour, V::AffineFour),
        (Encoding::AffineFive, V::AffineFive),
        (Encoding::SignedSix, V::SignedSix),
    ] {
        let mut bytes = vec![0; kind.bytes() * 3];
        assert!(Block::prepare(kind, &bytes[1..kind.bytes()]).is_none());
        let mut products = 0;
        for seed in u8::MIN..=u8::MAX {
            for (index, b) in bytes.iter_mut().enumerate() {
                *b = seed
                    .wrapping_add((index as u8).wrapping_mul(73))
                    .rotate_left((index % 8) as u32);
            }
            for (i, b) in bytes.chunks_exact_mut(kind.bytes()).enumerate() {
                let start = if matches!(kind, Encoding::SignedSix) {
                    kind.bytes() - 2
                } else {
                    0
                };
                b[start..start + 2].copy_from_slice(&[seed, 0x3c]);
                if start == 0 {
                    b[2..4].copy_from_slice(&[!seed, 0xb8]);
                }
                if i == 0 {
                    b[start + 1] = 0;
                }
            }
            let blocks: Vec<_> = bytes
                .chunks_exact(kind.bytes())
                .map(|b| Block::prepare(kind, b).unwrap())
                .collect();
            for sign in [-1.0, 1.0] {
                let mut result = Accumulator::default();
                let mut inputs = Vec::new();
                for (i, w) in blocks.iter().enumerate() {
                    let x: [f32; LANES] = core::array::from_fn(|j| {
                        sign * (seed.wrapping_add((j + i) as u8) as i8) as f32
                    });
                    let activation = linear::encode_grouped_q8_block(&x).unwrap();
                    result.apply(w, activation.scale, &activation.codes, &activation.sums);
                    inputs.push(activation);
                }
                let expected = linear::dot_grouped_weight_row(&bytes, &inputs, reference).unwrap();
                assert_eq!(
                    result.finish().unwrap().to_bits(),
                    expected.to_bits(),
                    "{kind:?} seed {seed}"
                );
                products += 1;
            }
        }
        println!("{kind:?} {products} products match Verdant");
    }
    let [mul, widen, add, narrow] = ORDERED;
    let wide = |op, a, b| linear::evaluate_wide(op, a, b).unwrap().unwrap();
    let a: [f32; LANES] = core::array::from_fn(|i| (i as f32).sin());
    let b: [f32; LANES] = core::array::from_fn(|i| (i as f32).cos());
    let mut sum = 0;
    for i in 0..LANES {
        let x = linear::evaluate_f32_scalar(mul, a[i], b[i]).unwrap();
        sum = wide(add, sum, wide(widen, u64::from(x.to_bits()), 0));
        let expected = wide(narrow, sum, 0);
        assert_eq!(
            u64::from(
                rows::ordered(ORDERED, &a[..=i], &b[..=i])
                    .unwrap()
                    .to_bits()
            ),
            expected
        );
    }
    assert!(rows::ordered([0; 4], &a, &b).is_none());
    assert!(rows::ordered(ORDERED, &a[1..], &b).is_none());
    println!("{LANES} ordered products match Verdant");
}
