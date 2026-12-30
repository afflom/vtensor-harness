// Build with the exact lowered rows and Verdant dependency used in the service.
#![allow(dead_code)]
use std::{hint::black_box, time::Instant};
use verdant_tensor::linear;
mod declarations;
mod rows;
mod view;
include!("exact.rs");

fn main() {
    let args: Vec<usize> = std::env::args()
        .skip(1)
        .map(|s| s.parse().unwrap())
        .collect();
    let [width, keys, heads] = args[..] else {
        panic!("supply the attention geometry")
    };
    let lanes = size_of::<std::arch::x86_64::__m256>() / size_of::<f32>();
    for (kind, codec) in [
        (declarations::GGML_TYPE_F16, view::View::Half),
        (declarations::GGML_TYPE_BF16, view::View::Brain),
    ] {
        let oracle = |word: u16| {
            linear::convert_float_storage(
                kind as u64,
                declarations::GGML_TYPE_F32 as u64,
                word.into(),
            )
            .unwrap()
            .unwrap() as u32
        };
        let table: Vec<Result<f32, u8>> = (0..=u16::MAX)
            .map(|w| Ok(f32::from_bits(oracle(w))))
            .collect();
        let mut encoded = vec![0u8];
        for word in 0..=u16::MAX {
            encoded.extend(word.to_ne_bytes());
        }
        let data = &encoded[1..];
        let mut decoded = vec![0.; table.len()];
        codec.decode(data, &mut decoded).unwrap();
        for (i, &x) in decoded.iter().enumerate() {
            let mut single = [0.];
            let raw = (i as u16).to_ne_bytes();
            codec.decode(&raw, &mut single).unwrap();
            assert_eq!(single[0].to_bits(), oracle(i as u16));
            assert_eq!(x.to_bits(), single[0].to_bits());
            if kind == declarations::GGML_TYPE_F16 {
                assert_eq!(rows::half(&raw).is_some(), x.is_finite());
            }
        }
        assert!(codec.decode(&data[1..], &mut decoded).is_none());
        assert!(codec.dot([u64::MAX; 4], data, &decoded).is_none());
        assert!(codec.dot(rows::ORDERED, &data[1..], &decoded).is_none());
        let mut words = Vec::new();
        for i in 0..keys * width {
            // Permute the finite fixture domain, including signed subnormal values.
            let code = (i as u16).wrapping_mul(0x9e37);
            let value = table[code as usize].unwrap();
            let w = if value.is_finite() { code } else { 0 };
            words.extend(w.to_ne_bytes());
        }
        let query: Vec<_> = (0..width + lanes)
            .map(|i| (i as f32).sin() / width as f32)
            .collect();
        let original = |bytes: &[u8], out: &mut [f32]| {
            for (dst, &word) in out.iter_mut().zip(bytes.as_chunks::<2>().0) {
                *dst = table[u16::from_ne_bytes(word) as usize].unwrap();
            }
        };
        let mut expected = vec![0.; query.len()];
        for n in 0..=query.len() {
            let sample = &words[..n * size_of::<u16>()];
            original(sample, &mut expected[..n]);
            let reference = rows::ordered(rows::ORDERED, &expected[..n], &query[..n]);
            assert_eq!(
                reference.map(f32::to_bits),
                codec
                    .dot(rows::ORDERED, sample, &query[..n])
                    .map(f32::to_bits)
            );
        }
        let mut times = Vec::new();
        let mut reference = None;
        let mut key = vec![0.; width];
        let mut value = vec![0.; width];
        let query = &query[..width];
        for direct in [false, true, true, false] {
            let mut answer = Vec::with_capacity(keys * heads);
            let start = Instant::now();
            for _ in 0..heads {
                for bytes in black_box(&words).chunks_exact(width * size_of::<u16>()) {
                    let dot = if direct {
                        codec.decode(bytes, black_box(&mut value)).unwrap();
                        codec.dot(rows::ORDERED, bytes, query)
                    } else {
                        original(bytes, black_box(&mut value));
                        original(bytes, &mut key);
                        rows::ordered(rows::ORDERED, &key, query)
                    };
                    black_box(&value);
                    answer.push(dot.unwrap().to_bits());
                }
            }
            times.push(start.elapsed().as_nanos());
            if let Some(prior) = &reference {
                assert_eq!(prior, &answer);
            } else {
                reference = Some(answer);
            }
        }
        println!("{{\"storage\":{kind},\"patterns\":{},\"rows\":{},\"width\":{width},\"lengths\":{},\"wallNs\":{times:?}}}",table.len(),keys*heads,width+lanes+1);
    }
}
