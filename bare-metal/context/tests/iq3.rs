use super::*;
use packed::iq3::{Bank, Pairs};
use prism_products::layout::*;

pub fn compare<const E: bool>(
    row: &[u8],
    x: &[packed::Group],
    y: &[packed::Group],
    expected: [u32; 2],
) {
    let mut bank = Bank::<E>::default();
    let (charge, prior) = bank.demand(&[x, y]);
    assert_eq!(prior, 0);
    {
        let p = bank.bind(&[x, y]);
        assert_eq!(
            evaluate::<Pairs<E>, 1>(row, [&p[0]]).map(f32::to_bits),
            [expected[0]]
        );
        assert_eq!(
            evaluate::<Pairs<E>, 2>(row, [&p[0], &p[1]]).map(f32::to_bits),
            expected
        );
        assert_eq!(
            evaluate::<Pairs<E>, 3>(row, [&p[1], &p[0], &p[1]]).map(f32::to_bits),
            [expected[1], expected[0], expected[1]]
        );
    }
    assert!(bank.bytes <= charge);
    let original = bank.built;
    assert_eq!(
        bank.demand(&[x, y]).1,
        (x.len() + y.len()) * packed::iq3::PER_BLOCK
    );
    let mut other = x.to_vec();
    for g in &mut other {
        g.0 = -g.0;
    }
    let p = bank.bind(&[&other]);
    let v = evaluate::<Pairs<E>, 1>(row, [&p[0]])[0];
    assert_eq!(
        v.to_bits(),
        oracle(if E { 21 } else { 18 }, row, &[], &other).to_bits()
    );
    assert_eq!(bank.built, original);
}

// Exhaust each SDK vector under each sign selector, alternating factor
// endpoints. Every integer result stays exactly representable here.
pub fn sweep<const E: bool>() {
    let (grid, fmt, count, signs) = if E {
        (
            Grid::Explicit,
            21,
            GRID_BYTES / VECTOR - BANK,
            1 << u8::BITS,
        )
    } else {
        (Grid::Indexed, 18, BANK, 1 << SIGN_BITS)
    };
    let x = [packed::group(1., core::array::from_fn(|i| i as i8))];
    let mut bank = Bank::<E>::default();
    let p = bank.bind(&[&x]);
    let mut b = vec![0; grid.bytes()];
    b[..HALF_BYTES].copy_from_slice(&half::f16::ONE.to_bits().to_le_bytes());
    for start in (0..count).step_by(GRID_CODES) {
        for selector in 0..signs {
            let (codes, aux) = b[HALF_BYTES..].split_at_mut(GRID_CODES);
            for (i, c) in codes.iter_mut().enumerate() {
                *c = (start + i) as u8;
            }
            let factor = if selector % 2 == 0 { MASK } else { 0 };
            if E {
                let (high, tail) = aux.split_at_mut(SUMS);
                high.fill(if start >= BANK { u8::MAX } else { 0 });
                let (masks, factors) = tail.split_at_mut(SUMS * GRID_MASKS);
                masks.fill(selector as u8);
                factors.fill(factor | (factor << NIB));
            } else {
                let mut word = u32::from(factor) << (u32::BITS as usize - NIB);
                for j in 0..GRID_MASKS {
                    word |= (selector as u32) << (j * SIGN_BITS);
                }
                for buf in aux.chunks_exact_mut(size_of::<u32>()) {
                    buf.copy_from_slice(&word.to_le_bytes());
                }
            }
            let actual = evaluate::<Pairs<E>, 1>(&b, [&p[0]])[0];
            assert_eq!(
                actual.to_bits(),
                oracle(fmt, &b, &[], &x).to_bits(),
                "{fmt} {start} {selector}"
            );
        }
    }
    println!(
        "IQ3 {fmt} verified {} code and selector combinations",
        count * signs
    );
}
