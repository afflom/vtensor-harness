#[path = "../src/host_rows.rs"]
mod packed;
use core::hint::black_box;
use prism_products::*;
const CASES: &[u8] = include_bytes!(env!("PACKED_CASES"));
const WIDTH: usize = include!(env!("PACKED_WIDTH"));
const FORMATS: &[u32] = &[8, 12, 13, 14, 18, 21];
fn ticks() -> u64 {
    static T: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    T.get_or_init(std::time::Instant::now).elapsed().as_nanos() as u64
}
fn word(source: &mut &[u8]) -> usize {
    let (a, b) = source.split_at(size_of::<u32>());
    *source = b;
    u32::from_le_bytes(a.try_into().unwrap()) as usize
}
#[inline(never)]
fn oracle(fmt: u32, row: &[u8], q: &[packed::Packet], p: &[packed::Group]) -> f32 {
    match fmt {
        8 => row
            .chunks_exact(Q8_BYTES)
            .zip(q)
            .map(|(b, (d, x))| Q8::prepare(b).unwrap().product(*d, x))
            .sum(),
        12 | 13 | 14 => {
            let e = match fmt {
                12 => Encoding::AffineFour,
                13 => Encoding::AffineFive,
                _ => Encoding::SignedSix,
            };
            let mut acc = Accumulator::default();
            for (b, (d, x, s)) in row.chunks_exact(e.bytes()).zip(p) {
                acc.apply(&Block::prepare(e, b).unwrap(), *d, x, s);
            }
            acc.finish().unwrap()
        }
        18 | 21 => {
            let grid = if fmt == 18 {
                Grid::Indexed
            } else {
                Grid::Explicit
            };
            grid.normalize(
                row.chunks_exact(grid.bytes())
                    .zip(p)
                    .map(|(b, (d, x, _))| Expert::prepare(grid, b).unwrap().term(*d, x))
                    .sum(),
            )
            .unwrap()
        }
        _ => panic!(),
    }
}
fn evaluate<C: packed::Coefficients, const N: usize>(
    row: &[u8],
    packets: [&[C::Input]; N],
) -> [f32; N] {
    let mut sums = [C::Sum::default(); N];
    packed::contract::<C>(row, &packets, &mut sums);
    sums.map(C::finish)
}
fn batch<const N: usize>(
    fmt: u32,
    row: &[u8],
    q: [&[packed::Packet]; N],
    p: [&[packed::Group]; N],
) -> [f32; N] {
    use packed::{Dictionary, Eight, Residues};
    match fmt {
        8 => evaluate::<Eight, N>(row, q),
        12 => evaluate::<Residues<12>, N>(row, p),
        13 => evaluate::<Residues<13>, N>(row, p),
        14 => evaluate::<Residues<14>, N>(row, p),
        18 => evaluate::<Dictionary<false>, N>(row, p),
        21 => evaluate::<Dictionary<true>, N>(row, p),
        _ => unreachable!(),
    }
}
#[inline(never)]
fn direct(fmt: u32, row: &[u8], q: &[packed::Packet], p: &[packed::Group]) -> f32 {
    batch(fmt, row, [q], [p])[0]
}
// Count calls independently of the decoder's geometry-derived receipts.
fn check_shared_preparation() {
    use core::sync::atomic::{AtomicUsize, Ordering::Relaxed};
    static PREPARES: AtomicUsize = AtomicUsize::new(0);
    struct Instrument(u8);
    impl packed::Coefficients for Instrument {
        type Input = u8;
        type Sum = usize;
        const BYTES: usize = 1;
        fn prepare(b: &[u8]) -> Self {
            PREPARES.fetch_add(1, Relaxed);
            Self(b[0])
        }
        fn apply(&self, total: &mut usize, input: &u8) {
            *total += usize::from(self.0) * usize::from(*input);
        }
        fn finish(total: usize) -> f32 {
            total as f32
        }
    }
    let w = [2, 3, 5, 7];
    for n in [1, 2, 3, 17, 257] {
        let xs: Vec<_> = (0..n).map(|i| [i as u8, 2, 0, 1]).collect();
        let inputs: Vec<_> = xs.iter().map(|a| a.as_slice()).collect();
        let mut sums = vec![usize::MAX; n];
        PREPARES.store(0, Relaxed);
        packed::contract::<Instrument>(&w, &inputs, &mut sums);
        assert_eq!(PREPARES.load(Relaxed), w.len());
        for (s, x) in sums.iter().zip(&xs) {
            assert_eq!(*s, usize::from(x[0]) * 2 + 13);
        }
    }
    println!("One preparation per block across all tested consumer counts");
}
fn main() {
    check_shared_preparation();
    for &fmt in FORMATS {
        let mut cases = CASES;
        let (mut n, mut old, mut new) = (0, 0u64, 0u64);
        while !cases.is_empty() {
            let id = word(&mut cases) as u32;
            let width = word(&mut cases);
            let len = word(&mut cases);
            let (row, rest) = cases.split_at(len);
            cases = rest;
            if id != fmt {
                continue;
            }
            // One packet spans every signed byte code. The other patterns
            // exercise saturating endpoints, exact zero and asymmetric signs.
            for profile in 0..4 {
                let x = |i: usize| match profile {
                    0 => i as i8,
                    1 => {
                        if i % 2 == 0 {
                            i8::MIN
                        } else {
                            i8::MAX
                        }
                    }
                    2 => 0,
                    _ => i8::MIN,
                };
                let scale = |i: usize| if i % 2 == 0 { 0.125f32 } else { -0.375 };
                let q: [packed::Packet; WIDTH / Q8_WIDTH] = core::array::from_fn(|j| {
                    (scale(j), core::array::from_fn(|i| x(i + j * Q8_WIDTH)))
                });
                let p: [packed::Group; WIDTH / LANES] = core::array::from_fn(|j| {
                    let codes: [i8; LANES] = core::array::from_fn(|i| x(i + j * LANES));
                    let sums = core::array::from_fn(|i| {
                        codes.as_chunks::<{ LANES / PARTS }>().0[i]
                            .iter()
                            .map(|&v| i16::from(v))
                            .sum()
                    });
                    (scale(j), codes, sums)
                });
                let q = &q[..width / Q8_WIDTH];
                let p = &p[..width / LANES];
                // Check every row first, outside the timed region, then
                // execute both orders so neither path always goes first.
                let reference = black_box(oracle(fmt, black_box(row), q, p)).to_bits();
                assert_eq!(
                    reference,
                    black_box(direct(fmt, black_box(row), q, p)).to_bits(),
                    "format {} case {}",
                    fmt,
                    n
                );
                // Evaluate distinct packets and a repeated packet in one pass.
                let mut alt_q = q.to_vec();
                let mut alt_p = p.to_vec();
                for (d, x) in &mut alt_q {
                    *d = -*d;
                    x.reverse();
                }
                for (d, x, s) in &mut alt_p {
                    *d = -*d;
                    x.reverse();
                    s.reverse();
                }
                let alternate = oracle(fmt, row, &alt_q, &alt_p).to_bits();
                let got = batch(fmt, row, [q, &alt_q, q], [p, &alt_p, p]).map(f32::to_bits);
                assert_eq!(
                    got,
                    [reference, alternate, reference],
                    "shared format {fmt} case {n}"
                );
                for reverse in [false, true] {
                    let clock = ticks();
                    let a = if reverse {
                        black_box(direct(fmt, black_box(row), q, p))
                    } else {
                        black_box(oracle(fmt, black_box(row), q, p))
                    };
                    let middle = ticks();
                    let b = if reverse {
                        black_box(oracle(fmt, black_box(row), q, p))
                    } else {
                        black_box(direct(fmt, black_box(row), q, p))
                    };
                    let end = ticks();
                    assert_eq!(a.to_bits(), reference);
                    assert_eq!(b.to_bits(), reference);
                    if reverse {
                        old += end - middle;
                        new += middle - clock;
                    } else {
                        old += middle - clock;
                        new += end - middle;
                    }
                }
                n += 1;
            }
        }
        assert!(n > 0);
        println!(
            "FORMAT {} cases {} reference {} packed {}",
            fmt, n, old, new
        );
    }
    println!("VERIFIED");
}
