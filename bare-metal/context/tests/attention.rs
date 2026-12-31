// Independent head-major replay. The generated program consumes history
// in row-major order, with a single live accumulator per output head.
use super::{encode, score, Fold};
use half::f16;
use prism_products::ops::{exponential, sigmoid};

fn trial<const H: usize, const G: usize>(width: usize, length: usize) {
    let data = |i: usize| ((i * 67 + 17) % 89) as f32 / 37. - 1.;
    let packed = (0..2 * H * width).map(data).collect::<Vec<_>>();
    let queries = Fold::<H, G>::inputs(&packed, width)
        .flatten()
        .copied()
        .collect::<Vec<_>>();
    let factor = 1. / (width as f32).sqrt();
    let mut stream = Fold::<H, G>::begin(width);
    let mut history = Vec::new();
    for t in 0..length {
        let values = |offset| (0..G * width).map(|i| data(offset + i)).collect::<Vec<_>>();
        // Include repeated keys, distinct values and both pivot orientations.
        let k = values(t / 2 * G * width);
        let v = values(1 + t * G * width);
        let half = |row: &[f32]| row.iter().copied().map(f16::from_f32).collect::<Vec<_>>();
        stream.push(
            &queries,
            &encode(&k).collect::<Vec<_>>(),
            &encode(&v).collect::<Vec<_>>(),
            factor,
        );
        history.push((half(&k), half(&v)));
        let key = &k[..width];
        let mut total = 0.0_f32;
        for query in queries.chunks_exact(width) {
            let mut dot = 0.0_f32;
            for j in 0..width {
                dot += query[j] * key[j];
            }
            total += dot.max(0.) * factor;
        }
        assert_eq!(
            score::pull(&queries, key, factor).to_bits(),
            total.to_bits()
        );
    }
    let result = stream.finish(&packed);
    assert_eq!(result.len(), H * width);
    for h in 0..H {
        let start = h * G / H * width;
        let mut sum = vec![0.0_f32; width];
        let mut mass = 0.0_f32;
        let mut pivot = f32::NEG_INFINITY;
        let input = &packed[2 * h * width..];
        assert_eq!(&queries[h * width..][..width], &input[..width]);
        for (k, v) in &history {
            let mut dot = 0.0_f64;
            for j in 0..width {
                dot += f64::from(input[j] * k[start + j].to_f32());
            }
            let score = dot as f32 * factor;
            let (old, new) = if mass == 0. {
                (0., 1.)
            } else if score > pivot {
                (exponential(pivot - score).unwrap(), 1.)
            } else {
                (1., exponential(score - pivot).unwrap())
            };
            pivot = pivot.max(score);
            mass = mass * old + new;
            for j in 0..width {
                sum[j] = sum[j] * old + v[start + j].to_f32() * new;
            }
        }
        for j in 0..width {
            let expected = sum[j] * (1. / mass) * sigmoid(input[width + j]).unwrap();
            assert_eq!(result[h * width + j].to_bits(), expected.to_bits());
        }
    }
}

pub fn check() {
    trial::<1, 1>(1, 1);
    trial::<5, 3>(17, 13);
    trial::<8, 2>(128, 24);
    let ties = [0., -0., 1.00048828125, 1.00146484375, -65504.];
    let bits = encode(&ties).map(f16::to_bits).collect::<Vec<_>>();
    assert_eq!(bits, [0, 0x8000, 0x3c00, 0x3c02, 0xfbff]);
    println!("Verified grouped streams, binary16 ties, ordered score and readout bits");
}
