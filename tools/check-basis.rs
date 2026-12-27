//! Independent exhaustive check of the two closed domains. No decoder tables
//! outside the locked, independently reproduced grid are used as an oracle.
#![forbid(unsafe_code)]
#![allow(dead_code)]
include!("../prism/products/rows.rs");

#[derive(Default)]
struct Trace(std::cell::RefCell<std::collections::BTreeMap<Contribution, i16>>);
impl Consequences for Trace {
    fn resolve(&self, view: Contribution, build: impl FnOnce() -> i16) -> i16 {
        if let Some(&y) = self.0.borrow().get(&view) {
            return y;
        }
        let value = build();
        assert!(self.0.borrow_mut().insert(view, value).is_none());
        value
    }
}
fn main() {
    let mut seen = std::collections::BTreeSet::new();
    for signed in SIGNED {
        for lanes in signed {
            assert!(seen.insert(lanes));
        }
    }
    let mut code = vec![0; Grid::Explicit.bytes()];
    code[..HALF].copy_from_slice(&0x3c00u16.to_le_bytes());
    let gate = Substitution::prepare(Grid::Explicit, &code).unwrap();
    let trace = Trace::default();
    let mut x = core::array::from_fn(|j| (j % GRID) as i8);
    let first = gate.resolve(1., &x, &trace);
    assert_eq!(trace.0.borrow().len(), 3);
    // Independent storage, scale and multiplier. Reuse the full integer term.
    code[..HALF].copy_from_slice(&0xbc00u16.to_le_bytes());
    code[HALF + CODES + SUMS + SUMS * GROUP_MASKS..].fill(0x11);
    let up = Substitution::prepare(Grid::Explicit, &code).unwrap();
    assert_eq!(up.resolve(0.5, &x, &trace), -1.5 * first);
    assert_eq!(trace.0.borrow().len(), 3);
    // A change to one pair leaves the other half shared.
    x.swap(0, 1);
    assert_eq!(up.resolve(1., &x, &trace), up.term(1., &x));
    assert_eq!(trace.0.borrow().len(), 5);
    code[HALF + CODES + SUMS] ^= 1;
    let changed = Substitution::prepare(Grid::Explicit, &code).unwrap();
    assert_eq!(changed.resolve(1., &x, &trace), changed.term(1., &x));
    assert_eq!(trace.0.borrow().len(), 7);
    let bank: Vec<_> = (0..CODES).map(|_| Published::empty()).collect();
    std::thread::scope(|scope| {
        for shift in 0..GRID {
            let bank = &bank;
            let up = &up;
            scope.spawn(move || {
                let mut z = x;
                z.rotate_left(shift);
                assert_eq!(up.resolve(1., &z, bank.as_slice()), up.term(1., &z));
            });
        }
    });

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
    let mut products = 0;
    for (rank, &magnitude) in ALPHABET.iter().enumerate() {
        for value in i8::MIN..=i8::MAX {
            assert_eq!(
                PRODUCTS[rank][value as u8 as usize],
                i16::from(magnitude) * i16::from(value)
            );
            products += 1;
        }
    }
    // Exhaust the activation alphabet in corresponding and reversed positions.
    for grid in [Grid::Explicit, Grid::Indexed] {
        for seed in u8::MIN..=u8::MAX {
            let mut block: Vec<_> = (0..grid.bytes())
                .map(|i| {
                    seed.wrapping_add(i as u8)
                        .rotate_left((i % u8::BITS as usize) as u32)
                })
                .collect();
            block[..HALF].copy_from_slice(&0xbc00u16.to_le_bytes());
            let direct = Expert::prepare(grid, &block).unwrap();
            let table = Substitution::prepare(grid, &block).unwrap();
            let mut x = core::array::from_fn(|i| seed.wrapping_add(i as u8) as i8);
            for d in [-1.0, -0.0, 0.25] {
                assert_eq!(direct.term(d, &x).to_bits(), table.term(d, &x).to_bits());
                assert_eq!(
                    direct.term(d, &x).to_bits(),
                    table.resolve(d, &x, bank.as_slice()).to_bits()
                );
                x.reverse();
            }
            block[..HALF].copy_from_slice(&0x7c00u16.to_le_bytes());
            assert!(Substitution::prepare(grid, &block).is_none());
            assert!(Substitution::prepare(grid, &block[1..]).is_none());
        }
    }
    println!(
        "Verified {products} signed scalar products in {} dictionary bytes",
        Substitution::DICTIONARY_BYTES
    );
    let mut vectors = 0;
    for (factor, alphabet) in BASIS.iter().enumerate() {
        let multiplier = 2 * factor as i32 + 1;
        for (code, patterns) in alphabet.iter().enumerate() {
            for (mask, coefficients) in patterns.iter().enumerate() {
                for (lane, &value) in coefficients.iter().enumerate() {
                    let magnitude = i32::from(TABLES[code * GRID + lane]) * multiplier;
                    let sign = if mask & (1 << lane) == 0 { 1 } else { -1 };
                    assert_eq!(i32::from(value), sign * magnitude);
                    let symbol = SYMBOL_GRID[code][mask][lane];
                    assert_eq!(
                        i32::from(ALPHABET[symbol as usize]) * multiplier,
                        i32::from(value)
                    );
                }
                vectors += 1;
            }
        }
    }
    println!("Verified {scales} binary16 encodings and {vectors} scaled signed IQ3 vectors");
}
