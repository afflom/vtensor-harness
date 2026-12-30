// Compare the numerical register view with the decoder's independently
// lowered byte stream. Rejection, sign bits and every subtotal matter.
use super::{encode, typed};
use core::mem::size_of;
use half::f16;
use prism_products::{LANES, Q8_BYTES, Q8_WIDTH, SUMS};

fn dense(v: f32) {
    let mut bytes = [0; size_of::<f32>()];
    let plain = encode::plain(&[v], &mut bytes).map(|_| u32::from_le_bytes(bytes));
    assert_eq!(typed::plain(v).map(f32::to_bits), plain);
    let rounded = encode::bfloat(&[v], &mut bytes).map(|_| u32::from_le_bytes(bytes));
    assert_eq!(
        typed::bfloat(v).map(f32::to_bits),
        rounded,
        "word {:08x}",
        v.to_bits()
    );
}

fn blocks(x: &[f32; LANES]) {
    let mut bytes = [0; size_of::<f32>() + LANES + size_of::<[i16; SUMS]>()];
    let expected = encode::grouped::<LANES, SUMS>(x, &mut bytes).map(|_| {
        let (head, tail) = bytes.split_at(size_of::<f32>());
        let (codes, sums) = tail.split_at(LANES);
        (
            u32::from_le_bytes(head.try_into().unwrap()),
            core::array::from_fn(|i| codes[i] as i8),
            core::array::from_fn(|i| {
                i16::from_le_bytes(sums.as_chunks::<{ size_of::<i16>() }>().0[i])
            }),
        )
    });
    assert_eq!(
        typed::grouped(x).map(|(d, q, s)| (d.to_bits(), q, s)),
        expected
    );
    for unit in x.as_chunks::<Q8_WIDTH>().0 {
        let mut bytes = [0; Q8_BYTES];
        let expected = encode::symmetric(unit, &mut bytes, |v| {
            let d = f16::from_f32(v);
            d.is_finite().then_some(d.to_bits())
        })
        .map(|_| {
            let (head, codes) = bytes.split_at(size_of::<u16>());
            (
                f16::from_le_bytes(head.try_into().unwrap())
                    .to_f32()
                    .to_bits(),
                core::array::from_fn(|i| codes[i] as i8),
            )
        });
        assert_eq!(
            typed::symmetric(unit).map(|(d, q)| (d.to_bits(), q)),
            expected
        );
    }
}

pub fn compare() {
    // Every possible high word at exact values and either side of the tie.
    let mid = 1 << (u16::BITS - 1);
    for high in 0..=u16::MAX {
        for low in [0, mid - 1, mid, mid + 1, u16::MAX] {
            dense(f32::from_bits(
                (u32::from(high) << u16::BITS) | u32::from(low),
            ));
        }
    }
    for v in [
        0.,
        -0.,
        f32::INFINITY,
        f32::NEG_INFINITY,
        f32::NAN,
        f32::MAX,
        f32::MIN,
        f32::MIN_POSITIVE,
        f32::from_bits(1),
    ] {
        blocks(&[v; LANES]);
        let mut input = [1.; LANES];
        input[LANES - 1] = v;
        blocks(&input);
    }
    // Scale sweeps cross binary16 underflow and overflow. Equal opposing
    // peaks straddle every possible position in the grouped packet.
    for i in 0..LANES {
        for sign in [-1.0, 1.0] {
            let peak = sign * f32::from(i8::MAX);
            let mut x =
                core::array::from_fn(|k| sign * (0.5 + ((k + i) % (i8::MAX as usize)) as f32));
            x[i] = peak;
            x[(i + 1) % LANES] = -peak;
            blocks(&x);
        }
    }
    for exp in 0..=u8::MAX {
        let unit = f32::from_bits(u32::from(exp) << f32::MANTISSA_DIGITS - 1);
        blocks(&core::array::from_fn(|i| unit * (i as i8 as f32)));
    }
    println!("Packet views agree with released byte ABI across high words, ties, signed extrema and exponents");
}
