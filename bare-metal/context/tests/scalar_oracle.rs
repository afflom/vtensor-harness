//! Execute Verdant's generated reduction, rounding and orientation programs.
include!("../.local/math.rs");
fn word(v: u64) -> f32 {
    f32::from_bits(v.try_into().unwrap())
}
fn log_positive(x: u64) -> u64 {
    // Softplus passes an already normalized, positive 1 + exp(x).
    match reference_log_prepare::run(x) {
        reference_log_prepare::Adt0::C0(v) => return v,
        reference_log_prepare::Adt0::C1 => (),
        _ => panic!("invalid log input"),
    }
    let offset = reference_log_offset::run(x, false).unwrap();
    let (reduced, segment) = reference_log_segment::run(offset).unwrap();
    let (magnitude, log_two) = reference_log_power::run(offset);
    let (inverse, center) = reference_log_center::run(segment);
    // The reference logarithm is a straight-line program in binary64.
    let mut slots = [0u64; 32];
    slots[..5].copy_from_slice(&[reduced, magnitude, log_two, inverse, center]);
    for i in 0..4 {
        slots[5 + i] = reference_log_coefficient::run(i as u64)
    }
    let mut stage = 0;
    while let Some((op, (a, b))) = reference_log_instruction::run(stage) {
        let dst = 9 + stage as usize;
        let a = slots[..dst][a as usize];
        let b = slots[..dst][b as usize];
        slots[dst] = match op {
            0 => (f64::from_bits(a) + f64::from_bits(b)).to_bits(),
            1 => f64::from(word(a)).to_bits(),
            2 => (f64::from_bits(a) as f32).to_bits().into(),
            5 => (a as f64).to_bits(),
            14 => (f64::from_bits(a) * f64::from_bits(b)).to_bits(),
            _ => panic!("unexpected wide operation"),
        };
        stage += 1;
    }
    slots[8 + stage as usize]
}
pub fn smooth(alpha: f32) -> f32 {
    use softplus::{Adt0 as Request, Adt1 as Step};
    let mut r = Request::C0(alpha.to_bits().into());
    loop {
        r = match softplus::run(r).unwrap() {
            Step::C0(v) => return word(v),
            Step::C1(v) => Request::C1(
                prism_products::ops::exponential(word(v))
                    .unwrap()
                    .to_bits()
                    .into(),
            ),
            Step::C2(unit, value) => Request::C2(unit, value, log_positive(unit)),
        };
    }
}
pub fn rotation(theta: f32) -> (f32, f32) {
    let (s, c) = match circular_prepare::run(theta.to_bits().into()).unwrap() {
        circular_prepare::Adt0::C0(s, c) => (s, c),
        circular_prepare::Adt0::C1(negative, mantissa, shift) => {
            let circular_reduce::Adt0::C0(quadrant, upper, fraction) =
                circular_reduce::run(mantissa, shift).unwrap();
            let square = circular_square::run(fraction).unwrap();
            let circular_magnitudes::Adt0::C0(s, c) =
                circular_magnitudes::run(fraction, square).unwrap();
            let circular_orient::Adt0::C0(s, c) =
                circular_orient::run(negative, quadrant, upper, s, c).unwrap();
            (s, c)
        }
    };
    (word(s), word(c))
}
