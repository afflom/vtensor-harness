// Compare every reachable pair of finite exponent fields. An opposite
// chunk follows a full chunk before a least-subnormal observation.
#![allow(dead_code, unused_parens)]
#[path = "source/ops.rs"]
mod candidate;
#[path = "control/ops.rs"]
mod control;

fn compare(x: &[f32], y: &[f32]) {
    let actual = candidate::contract(x, y).map(f32::to_bits);
    let reference = control::contract(x, y).map(f32::to_bits);
    assert_eq!(actual, reference);
}
#[no_mangle]
pub extern "C" fn edges() -> usize {
    let span: usize = env!("PRODUCT_SPAN").parse().unwrap();
    let cells: usize = env!("PRODUCT_CELLS").parse().unwrap();
    let fraction = f32::MANTISSA_DIGITS - 1;
    let field = f32::INFINITY.to_bits() >> fraction;
    let max = |e| f32::from_bits(((e + 1u32) << fraction) - 1);
    let mut cases = 0;
    let mut check = |x: &[f32], y: &[f32]| {
        compare(x, y);
        cases += 1;
    };
    for a in 0..field {
        for b in 0..field {
            let (x, y) = (max(a), max(b));
            check(&[x, -x, x], &[y, y, y]);
        }
    }
    for sum in 0..=2 * (field - 1) {
        let a = sum.min(field - 1);
        let b = sum - a;
        for sign in [1.0, -1.0] {
            let mut x = vec![max(a) * sign; span];
            let mut y = vec![max(b); span];
            for length in [cells - 1, cells, cells + 1] {
                check(&x[..length], &y[..length]);
            }
            check(&x[1..], &y[1..]);
            check(&x, &y);
            x.extend(std::iter::repeat_n(-max(a) * sign, span));
            y.extend_from_within(..);
            check(&x[..span + 1], &y[..span + 1]);
            check(&x, &y);
            x.push(f32::from_bits(1));
            y.push(sign);
            check(&x, &y);
            assert_eq!(candidate::contract(&x, &y), Some(sign * f32::from_bits(1)));
            for at in [span - 1, span, span + 1] {
                let old = x[at];
                x[at] = f32::NAN;
                check(&x, &y);
                assert!(candidate::contract(&x, &y).is_none());
                x[at] = old;
            }
        }
    }
    cases
}
fn main() {
    println!("{}", edges());
}
