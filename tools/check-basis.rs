//! Independent exhaustive check of the two closed domains. No decoder tables
//! outside the locked, independently reproduced grid are used as an oracle.
#![forbid(unsafe_code)]
#![allow(dead_code)]
include!("../prism/products/rows.rs");

fn main() {
    let mut scales = 0;
    for word in u16::MIN..=u16::MAX {
        let bytes = word.to_le_bytes();
        let decoded = half(&bytes);
        let sign = if word >> 15 == 0 { 1.0 } else { -1.0 };
        let exponent = (word >> 10) & 31;
        let fraction = f64::from(word & 1023) / 1024.0;
        let significand = fraction + f64::from(exponent != 0);
        if exponent == 31 {
            assert_eq!(decoded, None);
        } else {
            let reference = sign * significand * 2.0f64.powi(i32::from(exponent.max(1)) - 15);
            assert_eq!(decoded.unwrap().to_bits(), (reference as f32).to_bits());
        }
        scales += 1;
    }
    let mut vectors = 0;
    for (factor, alphabet) in BASIS.iter().enumerate() {
        let multiplier = 2 * factor as i32 + 1;
        for (code, patterns) in alphabet.iter().enumerate() {
            for (mask, coefficients) in patterns.iter().enumerate() {
                for (lane, &value) in coefficients.iter().enumerate() {
                    let magnitude = i32::from(TABLES[code * GRID + lane]) * multiplier;
                    let sign = if mask & (1 << lane) == 0 { 1 } else { -1 };
                    assert_eq!(i32::from(value), sign * magnitude);
                }
                vectors += 1;
            }
        }
    }
    println!("Verified {scales} binary16 encodings and {vectors} scaled signed IQ3 vectors");
}
