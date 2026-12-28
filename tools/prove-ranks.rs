// Included in an isolated copy of symbols.rs. Compare the coefficient
// maps themselves on their entire finite domain, independently of any
// checkpoint, activation sample, output width, layer or selected expert.
#[test]
fn signed_rank_commutes_with_dot() {
    let mut maximum = 0i64;
    let mut checked = 0;
    for (code, patterns) in WORDS.iter().enumerate() {
        let alphabet = if code < ENTRIES { INDEXED } else { EXPLICIT };
        for (mask, word) in patterns.iter().enumerate() {
            for lane in 0..GRID {
                let rank = (usize::from(*word) >> (lane * NIBBLE)) & (RANKS - 1);
                let coefficient = i64::from(alphabet[rank]);
                let magnitude = i64::from(TABLES[code * GRID + lane]);
                let signed = if mask & (1 << lane) != 0 { -magnitude } else { magnitude };
                assert_eq!(coefficient, signed);
                let endpoint = -i64::from(i8::MIN);
                assert!(4 * endpoint * coefficient.abs() <= i64::from(i16::MAX));
                for (factor, table) in BASIS.iter().enumerate() {
                    let value = coefficient * (1 + 2 * factor as i64);
                    assert_eq!(value, i64::from(table[code][mask][lane]));
                    maximum = maximum.max(value.abs() * endpoint);
                    checked += 1;
                }
            }
        }
    }
    // The triangle bound covers every partial sum for arbitrary Q8 inputs.
    assert!(maximum * LANES as i64 <= i64::from(i32::MAX));
    assert_eq!(checked, VECTORS * PATTERNS * GRID * FACTOR_COUNT);
    extern crate std;
    std::println!("{checked} signed coefficients");
}
