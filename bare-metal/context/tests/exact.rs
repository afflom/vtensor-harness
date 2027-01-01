#[allow(dead_code)]
#[path = "../.local/system/platform.rs"]
mod platform;
extern crate alloc;
#[allow(dead_code)]
#[path = "../src/demand.rs"]
mod demand;
use prism_products::layout::{FACTOR_MASK, GROUP_SIZE};
#[path = "../src/dual.rs"]
mod board_dual;
mod packed {
    include!("../src/host_rows.rs");
    fn lane(values: [i8; V]) -> Lane { load(&values) }
    include!(env!("PRECISION_TRIALS"));
    pub mod iq3 {
        include!("signed_basis.rs");
    }
}
#[path = "../src/reuse.rs"]
mod reuse;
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
            for (b, (d, x, _)) in row.chunks_exact(e.bytes()).zip(p) {
                // Independent SDK half-group sums, reconstructed from the codes.
                let s = core::array::from_fn(|j| {
                    x.as_chunks::<{ LANES / PARTS }>().0[j]
                        .iter()
                        .map(|&v| i16::from(v))
                        .sum()
                });
                acc.apply(&Block::prepare(e, b).unwrap(), *d, x, &s);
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
    assert_eq!(row.len() % C::BYTES, 0);
    let plan = packed::RowPlan::bind(&packets, row.len() / C::BYTES);
    let mut scratch = [C::Sum::default(); N];
    let mut out = [None; N];
    plan.execute::<C>(row, &mut scratch[..plan.workspace()], |i, v| {
        assert!(out[i].replace(v).is_none());
    });
    out.map(Option::unwrap)
}
fn batch<const N: usize>(
    fmt: u32,
    row: &[u8],
    q: [&[packed::Packet]; N],
    p: [&[packed::Group]; N],
) -> [f32; N] {
    use packed::{K12, K13, K14, K18, K21, K8};
    match fmt {
        8 => evaluate::<K8, N>(row, q),
        12 => evaluate::<K12, N>(row, p),
        13 => evaluate::<K13, N>(row, p),
        14 => evaluate::<K14, N>(row, p),
        18 => evaluate::<K18, N>(row, p),
        21 => evaluate::<K21, N>(row, p),
        _ => unreachable!(),
    }
}
#[inline(never)]
fn direct(fmt: u32, row: &[u8], q: &[packed::Packet], p: &[packed::Group]) -> f32 {
    batch(fmt, row, [q], [p])[0]
}
// Exercise each physical bit against the independent SDK. Start all half
// factors at 0.5 so even flipping an exponent bit keeps the input finite.
fn check_field_bits() {
    let mut checked = 0;
    for (fmt, size, factors) in [
        (8, Q8_BYTES, 0..2),
        (12, Encoding::AffineFour.bytes(), 0..4),
        (13, Encoding::AffineFive.bytes(), 0..4),
        (
            14,
            Encoding::SignedSix.bytes(),
            Encoding::SignedSix.bytes() - 2..Encoding::SignedSix.bytes(),
        ),
        (18, Grid::Indexed.bytes(), 0..2),
        (21, Grid::Explicit.bytes(), 0..2),
    ] {
        for sign in [-1, 1] {
            let code = |i: usize| ((i as i32 * 19 + 7) * sign) as i8;
            let q = [(1., core::array::from_fn(code))];
            let p = [packed::group(1., core::array::from_fn(code))];
            let mut row: Vec<_> = (0..size).map(|i| code(i) as u8).collect();
            for factor in row[factors.clone()].chunks_exact_mut(2) {
                factor.copy_from_slice(&half::f16::from_f32(0.5).to_le_bytes());
            }
            for byte in 0..size {
                for bit in 0..u8::BITS {
                    row[byte] ^= 1 << bit;
                    let expected = oracle(fmt, &row, &q, &p);
                    assert!(expected.is_finite());
                    assert_eq!(
                        direct(fmt, &row, &q, &p).to_bits(),
                        expected.to_bits(),
                        "format {fmt} byte {byte} bit {bit} sign {sign}"
                    );
                    row[byte] ^= 1 << bit;
                    checked += 1;
                }
            }
        }
    }
    println!("FIELD verified {checked} single-bit perturbations");
}
// Count calls independently of the decoder's geometry-derived receipts.
fn check_shared_preparation() {
    use core::sync::atomic::{AtomicUsize, Ordering::Relaxed};
    static PREPARES: AtomicUsize = AtomicUsize::new(0);
    struct Instrument(u8);
    impl packed::Coefficients for Instrument {
        const LANES: usize = 1;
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
        let plan = packed::RowPlan::bind(&inputs, w.len());
        assert_eq!(plan.workspace(), if n <= 2 { 0 } else { n });
        let mut scratch = vec![usize::MAX; plan.workspace()];
        let mut sums = vec![None; n];
        PREPARES.store(0, Relaxed);
        plan.execute::<Instrument>(&w, &mut scratch, |i, v| {
            assert!(sums[i].replace(v).is_none());
        });
        assert_eq!(PREPARES.load(Relaxed), w.len());
        for (s, x) in sums.iter().zip(&xs) {
            assert_eq!(*s, Some((usize::from(x[0]) * 2 + 13) as f32));
        }
    }
    println!("One preparation per block across all tested consumer counts");
}
fn check_basis() {
    use core::arch::x86_64::*;
    use prism_products::layout::*;
    let count = GRID_BYTES / VECTOR;
    let mut trials = 0;
    for code in 0..count {
        for sign in u8::MIN..=u8::MAX {
            let codes = core::array::from_fn(|i| (code + i) % count);
            let masks = [sign, !sign];
            let actual = packed::signed_lanes::<true>(codes, masks);
            let selectors = masks.map(|v| v & ((1 << SIGN_BITS) - 1));
            let indexed = packed::signed_lanes::<false>(codes, selectors);
            let expanded = selectors.map(|s| layout::sign(s.into()));
            let reference = packed::signed_lanes::<true>(codes, expanded);
            unsafe {
                assert_eq!(
                    _mm_movemask_epi8(_mm_cmpeq_epi8(indexed, reference)),
                    u16::MAX as i32
                );
            }
            let mut lanes = [0i8; size_of::<__m128i>()];
            unsafe {
                _mm_storeu_si128(lanes.as_mut_ptr().cast(), actual);
            }
            for (j, piece) in lanes.as_chunks::<VECTOR>().0.iter().enumerate() {
                let bits = (masks[j / 2] >> ((j % 2) * VECTOR)) & MASK;
                assert_eq!(*piece, signed(codes[j], usize::from(bits)));
            }
            trials += 1;
        }
    }
    println!(
        "BASIS {} mixed vectors, {} dictionary bytes, {} packet bytes",
        trials,
        packed::DICTIONARY_BYTES,
        size_of::<packed::Group>()
    );
}
fn check_products() {
    use reuse::{Key, Operator::*, Products};
    use std::rc::Rc;
    let dense = |a| Key::Dense(Rc::new(vec![a]));
    let group = |d, code| Key::Grouped(Rc::new(vec![packed::group(d, [code; LANES])]));
    let eight = |d| Key::Eight(Rc::new(vec![(d, [i8::MIN; Q8_WIDTH])]));
    // Two unrelated input frontiers may both fit. The last frontier's
    // size does not entitle it to discard another valid exact result.
    let mut independent = Products::default();
    for id in 0..2 {
        assert!(independent.retain(
            Matrix(id),
            &dense(id as f32),
            &vec![1.],
            1,
            usize::MAX,
            |_, _| true
        ));
        independent.settle(usize::MAX);
    }
    assert_eq!(independent.inventory().0, 2);
    assert_eq!(
        independent.get::<Vec<f32>>(Matrix(0), &dense(0.)).unwrap(),
        [1.]
    );
    independent.settle(0);
    assert_eq!(independent.charged, 0);
    let mut p = Products::default();
    let key = group(0.5, -3);
    let second = group(0.25, -3);
    let yes = |_: usize, _: u64| true;
    assert!(!p.retain(Matrix(0), &key, &vec![1., -0.], 100, 0, yes));
    assert!(
        !p.retain(Matrix(0), &key, &vec![1., -0.], 100, usize::MAX, |_, _| {
            false
        })
    );
    assert_eq!((p.charged, p.inventory()), (0, (0, 0)));
    assert!(!p.contains(Matrix(0)));
    assert!(p.retain(Matrix(0), &key, &vec![1., -0.], 100, usize::MAX, yes));
    let first = p.charged;
    let (count, shared) = p.inventory();
    assert_eq!(count, 1);
    assert!(shared > 0 && first > shared);
    let marginal = first - shared;
    let limit = first + marginal;
    // Equal content in independent allocations shares the retained key.
    let same = group(0.5, -3);
    assert!(!p.retain(Matrix(1), &second, &vec![8., 4.], 1, limit, yes));
    assert!(!p.retain(Matrix(1), &same, &vec![8., 4.], 1, limit - 1, yes));
    assert!(
        p.retain(Matrix(1), &same, &vec![8., 4.], 1, limit, |size, _| size
            == marginal)
    );
    assert_eq!(p.inventory(), (1, shared));
    assert_eq!(p.charged, limit);
    assert!(!p.ready(Matrix(2), &key));
    assert!(!p.ready(Mixture(0), &key));
    assert!(!p.ready(Matrix(0), &second));
    assert!(!p.ready(Matrix(0), &group(0.5, 3)));
    assert!(!p.ready(Matrix(0), &eight(0.5)));
    let charge = p.charged;
    p.settle(charge);
    let mut output = p.get::<Vec<f32>>(Matrix(0), &group(0.5, -3)).unwrap();
    output[0] = 2.;
    assert_eq!(output[0], 2.);
    assert_eq!(p.get::<Vec<f32>>(Matrix(1), &key).unwrap(), [8., 4.]);
    p.settle(charge);
    p.get::<Vec<f32>>(Matrix(0), &key).unwrap();
    assert!(p.retain(Matrix(0), &second, &vec![4., 5.], 50, usize::MAX, yes));
    assert_eq!(p.inventory(), (2, shared * 2));
    p.settle(2 * first);
    assert_eq!(p.charged, 2 * first);
    assert_eq!(p.inventory(), (2, shared * 2));
    assert!(p.ready(Matrix(0), &second) && p.ready(Matrix(0), &key) && !p.contains(Matrix(1)));
    assert_eq!(
        p.get::<Vec<f32>>(Matrix(0), &key)
            .unwrap()
            .into_iter()
            .map(f32::to_bits)
            .collect::<Vec<_>>(),
        [1f32.to_bits(), (-0f32).to_bits()]
    );
    p.settle(first);
    assert_eq!(p.inventory(), (1, shared));
    assert_eq!(p.charged, first);
    p.settle(0);
    assert_eq!(p.inventory(), (0, 0));
    assert_eq!(p.charged, 0);
    println!("Verified content interning, marginal admission and last owner release");
    assert!(!p.contains(Matrix(0)));
    let scores = reuse::Scores {
        count: 2,
        winner: 1,
        digest: [5; 32],
    };
    assert!(p.retain(Observation(0), &key, &scores, 100, usize::MAX, yes));
    assert_eq!(p.get::<reuse::Scores>(Observation(0), &same), Some(scores));
    assert!(!p.ready(Matrix(0), &key) && !p.ready(Observation(1), &same));
    assert!(!p.ready(Observation(0), &second));
    let budget = p.charged;
    p.settle(budget - 1);
    assert_eq!(p.charged, 0);
    assert!(!p.contains(Observation(0)));
    assert!(!p.retain(Observation(0), &key, &scores, 100, budget - 1, yes));
    for (a, b) in [
        (dense(0.), dense(-0.)),
        (eight(-0.), eight(0.)),
        (group(0., 0), group(-0., 0)),
    ] {
        assert!(a != b);
        let owners = demand::Partition::new([&a, &b, &a]);
        assert_eq!(owners.owners, [0, 1]);
        assert_eq!(owners.expand(vec![4, 7]), [4, 7, 4]);
    }
    println!("Exact encoded keys, expert isolation, immutable outputs, nonconsecutive demand and pressure verified");
}
#[path = "../src/strips.rs"]
mod strips;
#[allow(unused_parens)]
#[path = "../.local/system/table.rs"]
mod table;

// Dense observations consume the encoded scalar directly. Check single,
// paired and wider shared traversals against scalar arithmetic with an
// explicit binary32 rounding point before widening each product.
fn check_dense<C: packed::Coefficients<Input = f32>>(row: &[u8], reference: &[u32], rounded: bool) {
    let x: Vec<_> = (0..reference.len())
        .map(|i| {
            let raw = (i as i8) as f32 / 37.;
            if rounded {
                half::bf16::from_f32(raw).to_f32()
            } else {
                raw
            }
        })
        .collect();
    let y: Vec<_> = x.iter().copied().rev().collect();
    let scalar = |input: &[f32]| {
        let mut total = 0.0_f64;
        for (&bits, &value) in reference.iter().zip(input) {
            total += f64::from(f32::from_bits(bits) * value);
        }
        (total as f32).to_bits()
    };
    let (a, b) = (scalar(&x), scalar(&y));
    assert_eq!(evaluate::<C, 1>(row, [&x])[0].to_bits(), a);
    assert_eq!(evaluate::<C, 2>(row, [&x, &y]).map(f32::to_bits), [a, b]);
    assert_eq!(
        evaluate::<C, 3>(row, [&y, &x, &y]).map(f32::to_bits),
        [b, a, b]
    );
}

// Independent reference for the five table formats. The fixture contains
// the first and last actual rows of each verified operand. Exercise every
// split within an encoding unit, including a page ending inside a scale.
fn check_tables() {
    let mut bytes: &[u8] = include_bytes!(env!("TABLE_CASES"));
    let mut rows = 0;
    let mut splits = 0;
    let mut dense = [0, 0];
    let half = |b: &[u8]| half::f16::from_le_bytes([b[0], b[1]]).to_f32();
    let grid = [
        -127, -104, -83, -65, -49, -35, -22, -10, 1, 13, 25, 38, 53, 69, 89, 113,
    ];
    while !bytes.is_empty() {
        let fmt = word(&mut bytes) as u32;
        let width = word(&mut bytes);
        let len = word(&mut bytes);
        let (data, rest) = bytes.split_at(len);
        bytes = rest;
        let table = table::Table::bind(fmt, len, width);
        let reference: Vec<_> = (0..width)
            .map(|i| {
                match fmt {
                    0 => f32::from_le_bytes(data[4 * i..4 * i + 4].try_into().unwrap()),
                    1 => half(&data[2 * i..]),
                    30 => f32::from_bits(
                        u32::from(u16::from_le_bytes(data[2 * i..][..2].try_into().unwrap())) << 16,
                    ),
                    20 => {
                        let b = &data[(i / 32) * 18..];
                        let code = (b[2 + i % 16] >> ((i % 32) / 16 * 4)) & 15;
                        grid[code as usize] as f32 * half(b)
                    }
                    41 => {
                        let b = &data[(i / 128) * 18..];
                        let d = half(b);
                        if (b[2 + i % 128 / 8] >> (i % 8)) & 1 == 0 {
                            -d
                        } else {
                            d
                        }
                    }
                    _ => unreachable!(),
                }
                .to_bits()
            })
            .collect();
        match fmt {
            0 => {
                check_dense::<packed::K0>(data, &reference, false);
                dense[0] += 1;
            }
            30 => {
                check_dense::<packed::K30>(data, &reference, true);
                dense[1] += 1;
            }
            _ => {}
        }
        for split in 0..=table.unit() {
            let mut decoded = Vec::with_capacity(width);
            let ptr = decoded.as_ptr();
            let mut stream = strips::Rows::new(table.unit(), Vec::new());
            let mut emit = |s: &[u8]| table.project(s, &mut decoded);
            stream.push(&data[..split], &mut emit);
            stream.push(&data[split..], &mut emit);
            assert_eq!(
                stream.finish().0,
                if split % table.unit() == 0 {
                    0
                } else {
                    table.unit()
                }
            );
            assert_eq!(ptr, decoded.as_ptr());
            assert!(decoded
                .iter()
                .map(|x| x.to_bits())
                .eq(reference.iter().copied()));
            splits += 1;
        }
        rows += 1;
    }
    assert!(rows > 0);
    assert!(dense.iter().all(|&rows| rows > 0));
    println!("DENSE verified {dense:?} F32/BF16 rows with 1, 2 and 3 consumers");
    println!("TABLE verified {rows} rows across {splits} fragment boundaries");
}

fn check_dual() {
    use board_dual::*;
    let lo = GROUP_SIZE as i16 * i16::from(i8::MIN);
    let hi = GROUP_SIZE as i16 * i16::from(i8::MAX);
    let check = |m: [u8; SUMS], s: [i16; SUMS]| {
        let expected: i32 = m
            .iter()
            .zip(s)
            .map(|(&a, b)| i32::from(a) * i32::from(b))
            .sum();
        assert_eq!(unpack(&dual(s)), s);
        assert_eq!(expected, correction(&pack_minima(m), &dual(s)));
    };
    // All extremes of the full sum, including negative low digits,
    // then every reachable group sum paired with every legal minimum.
    for flags in 0..(1usize << SUMS) {
        let s = core::array::from_fn(|i| if flags & (1 << i) == 0 { lo } else { hi });
        for mask in 0..(1usize << SUMS) {
            check(
                core::array::from_fn(|i| if mask & (1 << i) == 0 { 0 } else { FACTOR_MASK }),
                s,
            );
        }
    }
    for a in lo..=hi {
        for b in 0..=FACTOR_MASK {
            let mut s = [hi; SUMS];
            let mut m = [FACTOR_MASK; SUMS];
            s[0] = a;
            m[0] = b;
            check(m, s);
            s.reverse();
            m.reverse();
            check(m, s);
        }
    }
    println!("Verified packed corrections across all signed group sums, minima and endpoint combinations");
}
// Evaluate the table once against independent SDK answers for every
// affine row. Reuse the first binding again after an unrelated input.
fn check_bound(
    row: &[u8],
    p: &[packed::Group],
    q: &[packed::Group],
    expected: [u32; 2],
    kind: u32,
) {
    use packed::{Bound, Terms};
    let tp: Vec<_> = p.iter().map(Terms::new).collect();
    let tq: Vec<_> = q.iter().map(Terms::new).collect();
    let a: Vec<_> = p.iter().zip(&tp).map(|(x, t)| Bound(x, t)).collect();
    let b: Vec<_> = q.iter().zip(&tq).map(|(x, t)| Bound(x, t)).collect();
    macro_rules! verify {
        ($kernel:ty) => {{
            assert_eq!(evaluate::<$kernel, 1>(row, [&a])[0].to_bits(), expected[0]);
            assert_eq!(
                evaluate::<$kernel, 2>(row, [&a, &b]).map(f32::to_bits),
                expected
            );
            assert_eq!(
                evaluate::<$kernel, 3>(row, [&a, &b, &a]).map(f32::to_bits),
                [expected[0], expected[1], expected[0]]
            );
        }};
    }
    match kind {
        12 => verify!(packed::P12<'_>),
        13 => verify!(packed::P13<'_>),
        _ => unreachable!(),
    }
}
fn check_partials() {
    use packed::{Bound, Coefficients, Terms};
    use prism_products::layout::*;
    let codes = core::array::from_fn(|i| (i as u8) as i8);
    let group = packed::group(-0.25, codes);
    let t = Terms::new(&group);
    assert_eq!(
        Terms::COUNT,
        Terms::PER_ROW * (usize::from(FACTOR_MASK) + 1)
    );
    let b = Bound(&group, &t);
    // The scale of the positive term is zero. Only the correction
    // survives, even when an affine scale shares a byte with a minimum.
    let mut row = [0u8; packed::K12::BYTES];
    row[HALF_BYTES..2 * HALF_BYTES].copy_from_slice(&half::f16::ONE.to_bits().to_le_bytes());
    for m in u8::MIN..=u8::MAX {
        for c in u8::MIN..=u8::MAX {
            let mut f = [0u8; SCALE_BYTES];
            f[SUMS / 2..SUMS].fill(m);
            f[SUMS..].fill(c);
            let expected = (0..SUMS)
                .map(|i| {
                    let factor = if i < SUMS / 2 {
                        m & FACTOR_MASK
                    } else {
                        ((m >> FACTOR_BITS) << NIB) | (c >> NIB)
                    };
                    i32::from(factor) * i32::from(group.2[i])
                })
                .sum::<i32>();
            row[2 * HALF_BYTES..2 * HALF_BYTES + SCALE_BYTES].copy_from_slice(&f);
            let value = evaluate::<packed::P12<'_>, 1>(&row, [core::slice::from_ref(&b)])[0];
            assert_eq!(value, -group.0 * expected as f32);
        }
    }
    println!("PARTIAL verified every header byte pair, independent scales and the shared correction table");
}
mod iq3;
fn check_projection() {
    use dispatch::*;
    use packed::Terms;
    use core::mem::size_of;
    for fmt in [Q4_K, Q5_K, Q6_K, IQ3_XXS, IQ3_S] {
        assert_eq!(slot(fmt), slot(Q4_K));
        assert_eq!(affine(fmt), matches!(fmt, Q4_K | Q5_K));
    }
    for fmt in [F32, BF16, Q8] {
        assert_ne!(slot(fmt), slot(Q4_K));
        assert!(!affine(fmt));
    }
    let n = Terms::COUNT / Terms::PER_ROW;
    let ample = usize::MAX;
    // Independently enumerate the live allocations. The table belongs
    // only to a missing owner, links and views to every remaining user.
    for owners in 1..=4 {
        for absent in 0..=owners {
            for blocks in [1, 3] {
                let charge = |bytes| platform::charge(bytes).unwrap();
                let peak = charge(blocks*size_of::<Terms>())*absent
                    + charge(owners*blocks*size_of::<packed::Bound>())
                    + charge(owners*size_of::<&[packed::Bound]>());
                for rows in 0..=n+1 {
                    let less = rows*owners*Terms::PER_ROW > absent*Terms::COUNT;
                    assert_eq!(Terms::admit(rows,blocks,owners,absent,peak),less);
                    assert!(!Terms::admit(rows,blocks,owners,absent,peak-1));
                }
            }
        }
    }
    for (rows,blocks,owners,absent) in [
        (n+1,0,1,1),(n+1,1,0,0),(n+1,1,1,2),(ample,1,2,0),
        (n+1,ample,1,1),(n+1,1,ample,ample),
    ] {
        assert!(!Terms::admit(rows,blocks,owners,absent,ample));
    }
    println!("Verified projection classes, product boundaries, capacity and overflow");
}
#[allow(unused_parens)]
#[path = "../.local/system/arithmetic.rs"]
mod law;
#[allow(dead_code)]
#[path = "../src/math.rs"]
mod math;

include!(env!("PACKET_ORACLE"));
mod packets;
mod scalar_trial;
fn check_numerical_program() {
    attention::check();
    scalar_trial::check();
    packets::compare();
    use dispatch::reduce;
    use half::{bf16, f16};
    // Preserve the rounding point between multiplication and accumulation.
    let eps = f32::EPSILON;
    let a = 1.0 + eps;
    let b = 1.0 - eps;
    assert_ne!(a.mul_add(b, -1.0), 0.0);
    assert_eq!(reduce::scaled(-1.0, a, b, 1), 0.);
    assert_eq!(reduce::wide(-1.0, a, b), 0.);
    assert_eq!(law::accumulate(-1., a, b), 0.);
    assert_eq!(law::mass(a, b, -1.), 0.);
    assert_eq!(law::attend(a, b, -1., 1.), 0.);
    assert_eq!(law::rotary_real(a, 1., b, 1.), 0.);
    assert_eq!(law::rotary_imag(a, 1., -1., b), 0.);
    assert_eq!(law::attention_output(3., 3., 0.), 0.5);
    assert_eq!(law::attenuation(a, a), 1.);
    assert_eq!(law::attenuation(a, b), law::attenuation(b, a));
    assert_eq!(law::route(a, a), 1.);
    assert_eq!(law::maximum(a, b), a);
    assert_eq!(law::gain(0.), 0.5);
    assert_eq!(law::gate(2., 0.), 1.);
    assert_eq!(law::inject(0.), 1.);
    assert_eq!(law::conditioning(-0.), 0.5);
    assert_eq!(law::conditioning(-4.), law::gain(-2.));
    assert_eq!(
        law::conditioning(f32::MIN_POSITIVE),
        law::gain(libm::sqrtf(1e-6))
    );
    assert_eq!(law::decay(1., -1., -2.), -2. * math::smooth(0.));
    assert_eq!(law::frequency(16., 4.), 0.25);
    assert_eq!(law::scale(4.), 0.5);
    assert_eq!(law::unit_norm(4.), 0.5);
    assert_eq!(law::reciprocal(4.), 0.25);
    assert_eq!(law::normalize(2., 4.), 0.5);
    assert_eq!(law::selected_mass(0.), f16::MIN_POSITIVE.to_f32());
    assert_eq!(law::inverse_mass(4.), 0.25);
    assert_eq!(law::sum(16777216., 1.), 16777217.);
    assert_eq!(law::pool(16777216., 1.), 16777216.);
    assert_eq!(law::product(-0., 1.).to_bits(), (-0f32).to_bits());
    let mut terms = [0.; SUMS];
    terms[..3].copy_from_slice(&[f32::MAX, -f32::MAX, 1.]);
    assert_eq!(reduce::signed(terms), 1.);
    assert_eq!(reduce::affine(1., terms), 1.);
    assert_eq!(reduce::indexed(1.), Grid::Indexed.normalize(1.).unwrap());
    for v in [
        0.,
        -0.,
        1.,
        -1.,
        a,
        b,
        f32::MIN_POSITIVE,
        f32::from_bits(1),
        f32::from_bits(0x3f80_8000),
        f32::from_bits(0x3f81_8000),
    ] {
        let mut bytes = [0; size_of::<f32>()];
        encode::plain(&[v], &mut bytes).unwrap();
        assert_eq!(bytes, v.to_le_bytes());
        encode::bfloat(&[v], &mut bytes).unwrap();
        assert_eq!(bytes, bf16::from_f32(v).to_f32().to_le_bytes());
    }
    for bad in [f32::INFINITY, f32::NEG_INFINITY, f32::NAN] {
        assert!(encode::plain(&[bad], &mut [0; size_of::<f32>()]).is_none());
        assert!(encode::bfloat(&[bad], &mut [0; size_of::<f32>()]).is_none());
    }
    assert_eq!(
        typed::symmetric(&[0.; Q8_WIDTH]).unwrap(),
        (0., [0; Q8_WIDTH])
    );
    assert_eq!(
        typed::grouped(&[0.; LANES]).unwrap(),
        packed::group(0., [0; LANES])
    );
    for sign in [1., -1.] {
        let mut x = [0.; LANES];
        x[0] = sign * i8::MAX as f32;
        x[1] = -x[0];
        for (i, v) in x[2..].iter_mut().enumerate() {
            *v = ((i % i8::MAX as usize) as f32 + 0.5) * sign;
        }
        let q = typed::symmetric(x[..Q8_WIDTH].try_into().unwrap()).unwrap();
        assert_eq!(q.0, f16::from_f32(1.).to_f32());
        assert_eq!(q.1, core::array::from_fn(|i| x[i].round() as i8));
        let expected = packed::group(-sign, x.map(|v| (-sign * v).round_ties_even() as i8));
        assert_eq!(typed::grouped(&x).unwrap(), expected);
    }
    println!("Verified packet rounding, signed ties, finite inputs and ordered reductions");
}
#[allow(dead_code)]
#[path = "../src/selection.rs"]
mod selection;
type V = Vec<f32>;
include!("../.local/system/routes.rs");
#[allow(unused_parens)]
mod score {
    include!("../.local/system/score.rs");
    include!("../.local/system/pull.rs");
}

include!("../.local/system/maps.rs");
include!("../.local/system/stream.rs");
mod attention;

fn check_maps() {
    use half::f16;
    let sigmoid = |v| prism_products::ops::sigmoid(v).unwrap();
    let x: [f32; 4] = [-0.0, 16777216.0, -1.0, 0.25];
    let y = [2.0, -16777216.0, 1.0 + f32::EPSILON, -2.0];
    let z = [0.5, 1.0, 1.0 - f32::EPSILON, 3.0];
    let weights = [1.0, z[0], 2.0, z[1], 3.0, z[2], 4.0, z[3]];
    let half = z.map(f16::from_f32);
    let check = |run: &dyn Fn(&mut [f32]), reference: &dyn Fn(usize) -> f32| {
        let mut out = x;
        run(&mut out);
        for (i, v) in out.iter().enumerate() {
            assert_eq!(v.to_bits(), reference(i).to_bits());
        }
    };
    check(&|a| mapped::divide(a, 3.0), &|i| x[i] / 3.0);
    check(&|a| mapped::weight(a, &y), &|i| x[i] * y[i]);
    check(&|a| mapped::scale_row(a, 0.5), &|i| x[i] * 0.5);
    check(&|a| mapped::tap(a, &y, (&weights, 2, 1)), &|i| {
        x[i] + y[i] * z[i]
    });
    check(
        &|a| prism_products::ops::inject(a, &y, &[1.0]).unwrap(),
        &|i| x[i] + (2.0 * sigmoid(1.0)) * y[i],
    );
    check(&|a| mapped::branch(a, &y, &z), &|i| x[i] + (y[i] + z[i]));
    check(&|a| mapped::delta(a, &z), &|i| x[i] * sigmoid(z[i]));
    check(&|a| mapped::pool(a, &y), &|i| x[i] + y[i]);
    check(&|a| mapped::attention(a, 0.5, &half, 0.75), &|i| {
        x[i] * 0.5 + half[i].to_f32() * 0.75
    });
    check(&|a| mapped::readout(a, 3.0, &z), &|i| {
        (x[i] * (1.0 / 3.0)) * sigmoid(z[i])
    });
    check(&|a| mapped::update_ordered(a, &y, -0.5), &|i| {
        x[i] + y[i] * -0.5
    });
    check(&|a| mapped::begin_ordered(a, 1.0), &|i| 0.0 + x[i] * 1.0);
    check(&|a| mapped::finish_ordered(a, &y, -0.5), &|i| {
        x[i] + y[i] * sigmoid(-0.5)
    });
    check(&|a| mapped::only_ordered(a, 0.25), &|i| {
        0.0 + x[i] * sigmoid(0.25)
    });
    println!("Verified scalar, row, half and strided column programs bit for bit");
}

fn check_ordered() {
    use demand::{finish, push, Routes, Traffic};
    // Unequal ranks, signed zero and rounding where association is observable.
    let values = [
        vec![16777216., -0.0, 1.0, 0.125],
        vec![-16777216., -0.0, -1.0, 0.375],
        vec![1.0, -0.0, f32::EPSILON, 0.5],
        vec![1.0, -0.0, f32::MIN_POSITIVE, -1.0],
    ];
    let mut cases = 0;
    for a in 0..values.len() {
        for b in 0..values.len() {
            for c in 0..values.len() {
                if a == b || b == c || a == c {
                    continue;
                }
                let routes = [vec![a, b, c], vec![c, a], vec![a], vec![]];
                let scales = [vec![1., 1., 1.], vec![0.5, 0.75], vec![1.], vec![]];
                let tail: Vec<_> = (0..routes.len()).map(|i| values[i].clone()).collect();
                let logits = vec![vec![0.], vec![-1.], vec![1.], vec![-0.]];
                let mut first = vec![std::ptr::null(); routes.len()];
                let mut traffic = Traffic::default();
                let carries = Routes::new(&routes, values.len())
                    .prepare(|s| s.extent(0, values.len(), values.len(), 1).0)
                    .fold(
                        |id, uses| vec![values[id].clone(); uses.len()],
                        |state, i, j, v| {
                            if j == 0 {
                                first[i] = v.as_ptr();
                            }
                            push(
                                state,
                                v,
                                scales[i][j],
                                mapped::begin_ordered,
                                mapped::update_ordered,
                            )
                        },
                        &mut traffic,
                    );
                let out = finish(
                    carries,
                    tail.clone(),
                    logits.clone(),
                    mapped::only_ordered,
                    mapped::finish_ordered,
                );
                assert_eq!(out.len(), routes.len());
                for (i, ids) in routes.iter().enumerate() {
                    if !ids.is_empty() {
                        assert_eq!(first[i], out[i].as_ptr());
                    }
                    let sigmoid = prism_products::ops::sigmoid(logits[i][0]).unwrap();
                    let mut expected = vec![0.0_f32; tail[i].len()];
                    for (&id, &weight) in ids.iter().zip(&scales[i]) {
                        for (lane, &v) in expected.iter_mut().zip(&values[id]) {
                            *lane += v * weight;
                        }
                    }
                    for (k, &v) in expected.iter().enumerate() {
                        assert_eq!(out[i][k].to_bits(), (v + tail[i][k] * sigmoid).to_bits());
                    }
                    cases += 1;
                }
            }
        }
    }
    println!("ORDERED verified {cases} bit-exact outputs and first-term ownership");
}

fn check_routing() {
    for logits in [
        vec![0.0, -0.0, 0.0],
        vec![1.0, 2.0, 2.0, -1.0, 0.0],
        vec![-128.0, 16.0, 0.0, 15.0, 1.0, -4.0, 15.0],
        vec![1.0, 1.0 + f32::EPSILON, 1.0 - f32::EPSILON],
    ] {
        let max = logits.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        let expected = logits.iter().position(|&v| v == max).unwrap();
        assert_eq!(selection::winner(&logits), expected);
        let mut p: V = logits
            .iter()
            .map(|v| prism_products::ops::exponential(*v - max).unwrap())
            .collect();
        let reciprocal = (1.0 / p.iter().map(|&v| v as f64).sum::<f64>()) as f32;
        for v in &mut p {
            *v *= reciprocal;
        }
        let mut order: Vec<_> = (0..p.len()).collect();
        order.sort_by(|&a, &b| p[b].partial_cmp(&p[a]).unwrap());
        for count in 1..=p.len() {
            let (ids, gains) = route(logits.clone(), count);
            assert_eq!(ids, &order[..count]);
            let mass = ids.iter().map(|&i| p[i] as f64).sum::<f64>() as f32;
            let divisor = mass.max(half::f16::MIN_POSITIVE.to_f32());
            assert_eq!(gains.len(), count);
            for (&id, gain) in ids.iter().zip(gains) {
                assert_eq!(gain.to_bits(), (p[id] / divisor).to_bits());
            }
        }
    }
    let x = 1.0 + f32::EPSILON;
    let y = 1.0 - f32::EPSILON;
    assert_ne!(x.mul_add(y, -1.0), 0.0);
    assert_eq!(score::coordinate(-1.0, x, y).to_bits(), 0);
    assert_eq!(score::head(-1.0, x, y).to_bits(), 0);
    assert_eq!(score::head(2.0, -1.0, 3.0), 2.0);
    println!("Verified ranked routing, gains, ties, rectification and rounding");
}

fn main() {
    packed::check_precision();
    println!("Verified widened and segmented integer reductions");
    check_maps();
    check_ordered();
    check_routing();
    check_numerical_program();
    check_projection();
    iq3::sweep::<false>();
    iq3::sweep::<true>();
    check_dual();
    check_partials();
    use packed::Coefficients;
    assert_eq!(packed::K18::GRID_GROUPS, LANES / layout::GROUP_SIZE);
    assert_eq!(packed::K21::GRID_GROUPS, LANES / layout::GROUP_SIZE);
    assert_eq!(packed::K8::GRID_GROUPS, 0);
    check_tables();
    check_products();
    check_field_bits();
    check_basis();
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
                    packed::group(scale(j), codes)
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
                match fmt {
                    12 => check_bound(row, p, &alt_p, [reference, alternate], 12),
                    13 => check_bound(row, p, &alt_p, [reference, alternate], 13),
                    18 => iq3::compare::<false>(row, p, &alt_p, [reference, alternate]),
                    21 => iq3::compare::<true>(row, p, &alt_p, [reference, alternate]),
                    _ => {}
                }
                let pair = batch(fmt, row, [q, &alt_q], [p, &alt_p]).map(f32::to_bits);
                assert_eq!(pair, [reference, alternate], "paired format {fmt} case {n}");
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
