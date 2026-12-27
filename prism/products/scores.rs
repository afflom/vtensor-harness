//! Report target probabilities with the same binary32 reduction and
//! logarithm on both hosts, independent of platform expf/logf libraries.
use super::ops;

#[no_mangle]
pub extern "C" fn prism_score_exp(x: f32) -> f32 {
    if x == f32::NEG_INFINITY {
        return 0.0;
    }
    assert!(x.is_finite() && x <= 0.0);
    ops::exponential(x).expect("invalid probability exponent")
}

#[no_mangle]
pub extern "C" fn prism_score_log(p: f32) -> f32 {
    // server-task uses the lowest finite value to encode log(0) in JSON.
    if p == 0.0 {
        return f32::MIN;
    }
    assert!(p > 0.0 && p <= 1.0);
    // A positive binary32 is normal in binary64. Reduce around one so
    // log(m) = 2 atanh((m-1)/(m+1)) converges without cancellation.
    const F: u32 = f64::MANTISSA_DIGITS - 1;
    const ONE: u64 = 1.0f64.to_bits();
    let bits = f64::from(p).to_bits();
    let mut power = (bits >> F) as i32 - (ONE >> F) as i32;
    let mut m = f64::from_bits(ONE | (bits & ((1u64 << F) - 1)));
    if m > core::f64::consts::SQRT_2 {
        m *= 0.5;
        power += 1;
    }
    let z = (m - 1.0) / (m + 1.0);
    let mut term = z;
    let mut denominator = 1.0;
    let mut sum = z;
    loop {
        term *= z * z;
        denominator += 2.0;
        let next = sum + term / denominator;
        if next == sum {
            break;
        }
        sum = next;
    }
    (f64::from(power) * core::f64::consts::LN_2 + 2.0 * sum) as f32
}
