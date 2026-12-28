//! Differential test against the unmodified source selected by Cargo.
use verdant_tensor::{
    linear::{evaluate_f32_scalar, exponential_f32},
    scalars, TensorComputeError,
};
mod original;
use original::WeightedMeanF32 as Reference;
use verdant_tensor::linear::WeightedMeanF32 as Lowered;
mod weighted;
fn bits(x: f32) -> u64 {
    x.to_bits().into()
}
fn main() {
    const EDGE: [f32; 15] = [
        0.,
        -0.,
        1.,
        -1.,
        0.5,
        -0.5,
        f32::from_bits(1),
        -f32::from_bits(1),
        f32::MIN_POSITIVE,
        f32::MAX,
        f32::MIN,
        f32::INFINITY,
        f32::NEG_INFINITY,
        f32::NAN,
        f32::from_bits(0xff800001),
    ];
    let edge = EDGE;
    let mut count = 0;
    for raised in [false, true] {
        for prior in edge {
            for weight in edge {
                let mut words = [prior; EDGE.len()];
                weighted::blend(&mut words, &edge, raised, weight);
                for (&sample, &got) in edge.iter().zip(&words) {
                    let expected = verdant_weighted_blend::run(
                        raised,
                        bits(prior),
                        bits(sample),
                        bits(weight),
                    )
                    .unwrap();
                    assert_eq!(bits(got), expected);
                    count += 1;
                }
                let mut value = [prior];
                weighted::scale(&mut value, weight);
                assert_eq!(
                    bits(value[0]),
                    bits(evaluate_f32_scalar(scalars::two_u64(), prior, weight).unwrap())
                );
            }
        }
    }
    let mut seed = 0x517cc1b7u32;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed
    };
    for raised in [true, false] {
        for _ in 0..4096 {
            let mut words = [0.; 33].map(|_| f32::from_bits(next()));
            let row = words.map(|_| f32::from_bits(next()));
            let factor = f32::from_bits(next());
            let source = words;
            weighted::blend(&mut words, &row, raised, factor);
            for ((&a, &b), &y) in source.iter().zip(&row).zip(&words) {
                let expected =
                    verdant_weighted_blend::run(raised, bits(a), bits(b), bits(factor)).unwrap();
                assert_eq!(bits(y), expected);
                count += 1;
            }
        }
    }
    for width in [0, 1, 3, 4, 7, 8, 17, 128, 256, 513] {
        let mut a = Reference::new(width);
        let mut b = Lowered::new(width);
        assert!(a.push(1., Some(&vec![2.; width + 1])).is_err());
        assert!(b.push(1., Some(&vec![2.; width + 1])).is_err());
        for i in 0..257 {
            let row = (0..width)
                .map(|_| (next() as i32 as f32) / (i32::MAX as f32))
                .collect::<Vec<_>>();
            let score = match i % 5 {
                0 => i as f32,
                1 => -0.,
                2 => 0.,
                3 => i as f32 - 1.,
                _ => -100.,
            };
            let v = (!matches!(i % 7, 0 | 2)).then_some(&row[..]);
            a.push(score, v).unwrap();
            b.push(score, v).unwrap();
            count += v.map_or(0, |r| r.len());
        }
        assert_eq!(
            a.finish()
                .unwrap()
                .into_iter()
                .map(bits)
                .collect::<Vec<_>>(),
            b.finish()
                .unwrap()
                .into_iter()
                .map(bits)
                .collect::<Vec<_>>()
        );
    }
    println!("Weighted mean {count} coordinate visits, matched");
}
