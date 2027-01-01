// Query the actual coefficient decoder. For each source byte, seek two
// legal byte changes whose effects differ in a single coefficient. A
// nonzero code at that coordinate distinguishes at least one of the two
// pairs, independently of all other activation codes. Scale is separate.
#![allow(dead_code)]
// The compiler supplies the two checked decoders here.

fn evidence(grid: Grid) {
    let mut raw = vec![0u8; grid.bytes()];
    let unit = (u16::MIN..=u16::MAX)
        .find(|n| half(&n.to_le_bytes()) == Some(1.0))
        .unwrap();
    raw[..HALF].copy_from_slice(&unit.to_le_bytes());
    let decode = |bytes: &[u8]| {
        let value = Expert::prepare(grid, bytes).unwrap().coefficients;
        let packed = match grid {
            Grid::Indexed => compact::<false>(bytes),
            Grid::Explicit => compact::<true>(bytes),
        };
        assert_eq!(value, packed);
        value
    };
    let base = decode(&raw);
    let mut variants = Vec::new();
    let mut proofs = vec![[None; LANES]; grid.bytes()];
    // Isolated one-byte perturbations are also seeds for mixed differences.
    for pos in HALF..grid.bytes() {
        for value in 1..=u8::MAX {
            raw[pos] = value;
            let v = decode(&raw);
            raw[pos] = 0;
            let mut delta = (0..LANES).filter(|&k| v[k] != base[k]);
            if let Some(k) = delta.next() {
                if delta.next().is_none() && proofs[pos][k].is_none() {
                    proofs[pos][k] = Some((value, pos, 0, i32::from(v[k]) - i32::from(base[k])));
                    variants.push((pos, value, k, v[k]));
                }
            }
        }
    }
    for pos in HALF..grid.bytes() {
        for bit in 0..u8::BITS {
            let value = 1u8 << bit;
            raw[pos] = value;
            let a = decode(&raw);
            for &(other, seed, k, v) in &variants {
                if pos == other || proofs[pos][k].is_some() || base[k] == a[k] {
                    continue;
                }
                raw[other] = seed;
                let b = decode(&raw);
                raw[other] = 0;
                let d = (i32::from(b[k]) - i32::from(a[k])) - (i32::from(v) - i32::from(base[k]));
                if d != 0 && (0..LANES).all(|i| i == k || a[i] == b[i]) {
                    proofs[pos][k] = Some((value, other, seed, d));
                }
            }
            raw[pos] = 0;
        }
    }
    println!("{grid:?} {} {HALF} {LANES}", grid.bytes());
    for (pos, proof) in proofs.iter().enumerate().skip(HALF) {
        for (k, w) in proof.iter().enumerate() {
            if let Some((change, other, seed, d)) = w {
                println!("{pos} {k} {change} {other} {seed} {d}");
            }
        }
    }
}
fn main() {
    evidence(Grid::Indexed);
    evidence(Grid::Explicit);
}
