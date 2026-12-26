// Independent reference arithmetic, linked only into the verification tool.
mod rows;
use rows::{Accumulator, Block, Encoding, LANES, ORDERED};
use verdant_tensor::linear::{self, GroupedWeightEncoding as V};

fn main() {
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
                sum += w.term(a.scale, &a.codes);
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
