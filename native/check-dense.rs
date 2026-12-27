//! Compare complete folds with the independent portable K implementation.
#![allow(dead_code)]
#[path = "lowered/rows.rs"]
mod lowered;
#[path = "original/rows.rs"]
mod original;

fn main() {
    use lowered::Encoding as K;
    use original::{Encoding as Ref, LANES, PARTS};
    let mut state = 1_u32;
    // Vary bit planes independently of the activation permutation.
    let mut byte = || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state as u8
    };
    for (reference, native) in [
        (Ref::AffineFour, K::AffineFour),
        (Ref::AffineFive, K::AffineFive),
        (Ref::SignedSix, K::SignedSix),
    ] {
        assert_eq!(reference.bytes(), native.bytes());
        let mut expected = original::Accumulator::default();
        let mut actual = lowered::Accumulator::default();
        for seed in u8::MIN..=u8::MAX {
            let mut bytes: Vec<_> = (0..native.bytes()).map(|_| byte()).collect();
            let end = bytes.len() - size_of::<u16>();
            let at = if matches!(native, K::SignedSix) {
                end
            } else {
                0
            };
            let scale = u16::from_le_bytes([byte(), byte()]) & 0xfbff;
            bytes[at..][..2].copy_from_slice(&scale.to_le_bytes());
            if at == 0 {
                bytes[3] &= 0xfb;
            }
            let a = original::Block::prepare(reference, &bytes).unwrap();
            let b = lowered::Block::prepare(native, &bytes).unwrap();
            let codes: [i8; LANES] = core::array::from_fn(|i| match seed {
                u8::MIN => i8::MIN,
                u8::MAX => i8::MAX,
                _ if seed % 2 == 0 => seed.wrapping_add(i as u8) as i8,
                _ => byte() as i8,
            });
            let sums = codes.as_chunks::<{ LANES / PARTS }>().0;
            let sums = core::array::from_fn(|i| sums[i].iter().copied().map(i16::from).sum());
            let d = f32::from(seed as i8) / f32::from(u8::MAX);
            let input = lowered::Input::new(d, &codes, sums);
            expected.apply(&a, d, &codes, &sums);
            actual.apply(&b, &input);
            assert_eq!(
                expected.finish().unwrap().to_bits(),
                actual.finish().unwrap().to_bits(),
                "{native:?} fold {seed}"
            );
            assert!(lowered::Block::prepare(native, &bytes[..end]).is_none());
            bytes[at..][..2].copy_from_slice(&0x7c00_u16.to_le_bytes());
            assert!(lowered::Block::prepare(native, &bytes).is_none());
        }
    }
}
