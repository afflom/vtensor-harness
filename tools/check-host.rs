// Exercise the no_std provider through a host driver. The fixture delegates
// BLAKE3 to the exact Prism library used by both JavaScript applications.
use prism_products::{provider::*, Accumulator, Q8_BYTES, Q8_WIDTH};
use std::io::Write;
use std::process::{Command, Stdio};
fn digest(s: &str) -> Kappa {
    let hex = s.strip_prefix("blake3:").unwrap();
    assert_eq!(hex.len(), size_of::<Kappa>() * 2);
    core::array::from_fn(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap())
}
use cells::{Borrowed, CellHost, Charge, Extent, Sealed};
impl CellHost for Board {
    fn available(&self) -> usize {
        self.data.len()
    }
    fn publish(&mut self, id: Kappa, e: Extent, bytes: Sealed<&[u8]>) -> Option<usize> {
        let n = bytes.bytes().len();
        if n > self.available() {
            return None;
        }
        self.pages.push((id, e, bytes.persist()?));
        Some(n)
    }
    fn extent(&self, id: Kappa) -> Option<Extent> {
        self.pages.iter().find(|p| p.0 == id).map(|p| p.1)
    }
    fn borrow(&mut self, id: Kappa) -> Option<(Borrowed<'_>, usize)> {
        if let Some(data) = self.external.as_ref() {
            return Some((Borrowed::External(data), data.len()));
        }
        self.pages
            .iter()
            .find(|p| p.1.payload() == id)
            .map(|p| (Borrowed::Resident(p.2.borrow()), 0))
    }
    fn settle_cells(&mut self, _: Kappa, c: Charge, ok: bool) {
        self.charges.push((c, ok));
    }
}
struct Board {
    pages: Vec<(Kappa, Extent, Sealed<Vec<u8>>)>,
    external: Option<Vec<u8>>,
    generation: Kappa,
    projections: Vec<Projection>,
    charges: Vec<(Charge, bool)>,
    active: Activation,
    data: [u8; Q8_BYTES],
    expert: Vec<u8>,
    offers: Vec<Quote>,
    terms: Vec<prism_products::Published>,
    calls: usize,
    operations: Vec<(Work, bool)>,
    settled: Vec<(usize, bool)>,
}
impl Host for Board {
    fn settle_operation(&mut self, _: Kappa, work: Work, ok: bool) {
        self.operations.push((work, ok));
    }
    fn generation(&self) -> Kappa {
        self.generation
    }
    fn expert_quotes(&self, _: View) -> Option<(usize, &[Quote])> {
        Some((prism_products::Substitution::DICTIONARY_BYTES, &self.offers))
    }
    fn take_projection(&mut self, v: View) -> Option<Projection> {
        let i = self.projections.iter().position(|p| p.matches(v))?;
        Some(self.projections.swap_remove(i))
    }
    fn retain_projection(&mut self, p: Projection) {
        self.projections.push(p)
    }
    fn capabilities(&self) -> Activation {
        self.active
    }
    fn kappa(data: &[u8]) -> Kappa {
        let mut child=Command::new("node").args(["--input-type=module","-e",
          "import {kappa} from './node_modules/prism-code/src/blake3.mjs';import {readFileSync} from 'node:fs';console.log(kappa(readFileSync(0)))"])
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(data).unwrap();
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success());
        digest(std::str::from_utf8(&out.stdout).unwrap().trim())
    }
    fn resolve(&mut self, root: Kappa, view: View) -> Option<&[u8]> {
        if let Profile::Expert(_) = view.profile {
            return (root == self.active.weights && view.offset == 0).then_some(&self.expert);
        }
        (root == self.active.weights
            && view.offset == 0
            && matches!(view.profile, Profile::Symmetric))
        .then_some(&self.data)
    }
    fn dispatch(&mut self, view: View, prepared: &Prepared, workers: u32) -> Option<()> {
        assert_eq!(workers, self.active.workers);
        if let Profile::Expert(grid) = view.profile {
            let reference = prism_products::Expert::prepare(grid, &self.expert)?;
            for code in [i8::MIN, -1, 0, 1, i8::MAX] {
                let x = [code; prism_products::LANES];
                let mut out = 0.;
                if matches!(prepared, Prepared::Dictionary(_)) {
                    prepared.apply_resolved(
                        Input::Expert(1., &x),
                        &mut out,
                        self.terms.as_slice(),
                    )?;
                } else {
                    prepared.apply(Input::Expert(1., &x), &mut out, &mut Accumulator::default())?;
                }
                assert_eq!(out.to_bits(), (0.0 + reference.term(1., &x)).to_bits());
            }
            return Some(());
        }
        for code in [i8::MIN, -1, 0, 1, i8::MAX] {
            let mut y = 0.0;
            prepared.apply(
                Input::Symmetric(0x3c00, &[code; Q8_WIDTH]),
                &mut y,
                &mut Accumulator::default(),
            )?;
            assert_eq!(y, code as f32 * Q8_WIDTH as f32);
        }
        self.calls += 1;
        Some(())
    }
    fn settle(&mut self, _: Kappa, _: View, bytes: usize, ok: bool) {
        self.settled.push((bytes, ok));
    }
}
use prism_products::ops;
#[path = "../prism/products/scores.rs"]
mod scores;

fn check_scores() {
    assert_eq!(scores::prism_score_exp(f32::NEG_INFINITY), 0.0);
    assert_eq!(scores::prism_score_exp(0.0), 1.0);
    assert_eq!(scores::prism_score_log(0.0), f32::MIN);
    // Compare each exponent at mantissa samples and every representable
    // probability in the bin immediately below one, where cancellation matters.
    let one = 1.0f32.to_bits();
    let half = 0.5f32.to_bits();
    let stride = 1 << (f32::MANTISSA_DIGITS / 2);
    for bits in (1..half).step_by(stride).chain(half..=one) {
        let p = f32::from_bits(bits);
        assert_eq!(scores::prism_score_log(p), f64::from(p).ln() as f32);
    }
}

fn main() {
    check_scores();
    let table = prism_products::Substitution::DICTIONARY_BYTES;
    let quotes = [
        Quote {
            kernel: Kernel::Direct,
            ticks: 2,
            peak_bytes: 0,
        },
        Quote {
            kernel: Kernel::Dictionary,
            ticks: 1,
            peak_bytes: table,
        },
    ];
    assert_eq!(select(table, quotes), Some(Kernel::Dictionary));
    assert_eq!(select(table - 1, quotes), Some(Kernel::Direct));
    assert_eq!(select(table, []), None);
    let mut args = std::env::args().skip(1);
    let mut next = || args.next().unwrap();
    let active = Activation {
        model: digest(&next()),
        weights: digest(&next()),
        surface: digest(&next()),
        available: next().parse().unwrap(),
        workers: next().parse().unwrap(),
    };
    let expected = digest(&next());
    let mut data = [1; Q8_BYTES];
    data[..size_of::<u16>()].copy_from_slice(&0x3c00u16.to_le_bytes());
    let view = View {
        payload: Board::kappa(&data),
        offset: 0,
        profile: Profile::Symmetric,
    };
    let board = Board {
        active,
        data,
        expert: vec![],
        offers: vec![],
        terms: (0..table / size_of::<prism_products::Published>())
            .map(|_| prism_products::Published::empty())
            .collect(),
        pages: vec![],
        external: None,
        generation: active.weights,
        projections: vec![],
        charges: vec![],
        calls: 0,
        operations: vec![],
        settled: vec![],
    };
    let mut provider = Provider::activate(board, expected).unwrap();
    let projection = provider.project(view).unwrap();
    provider.apply(&projection).unwrap();
    provider.apply(&projection).unwrap();
    let mut corrupted = view;
    corrupted.payload[0] ^= 1;
    assert!(provider.execute(corrupted).is_none());
    assert!(provider
        .execute(View {
            offset: u64::MAX,
            ..view
        })
        .is_none());
    let mut out = [0.0];
    provider
        .compute(Operation::Rms {
            input: &[2.0],
            epsilon: 0.0,
            output: &mut out,
        })
        .unwrap();
    assert_eq!(out, [1.0]);
    provider
        .compute(Operation::Hyper {
            input: &[1.0, 3.0],
            weights: &[0.0, 0.0],
            gated: true,
            scale: 1.0,
            output: &mut out,
        })
        .unwrap();
    assert_eq!(out, [2.0]);
    let mut state = [1.0];
    provider
        .compute(Operation::Delta {
            step: prism_products::ops::Delta {
                key: &[1.0],
                value: &[3.0],
                log_decay: &[0.0],
                gain: 0.5,
            },
            state: &mut state,
            scratch: &mut [0.0],
            projection: Some((&[3.0], &mut out)),
        })
        .unwrap();
    assert_eq!((state, out), ([2.0], [6.0]));
    assert!(provider
        .compute(Operation::Rms {
            input: &[],
            epsilon: 0.0,
            output: &mut out
        })
        .is_none());
    let prior = state;
    for gates in [&[][..], &[1.0, 2.0][..], &[f32::INFINITY][..]] {
        assert!(provider
            .compute(Operation::Delta {
                step: prism_products::ops::Delta {
                    key: &[1.0],
                    value: &[3.0],
                    log_decay: gates,
                    gain: 0.5
                },
                state: &mut state,
                scratch: &mut [0.0],
                projection: Some((&[3.0], &mut out))
            })
            .is_none());
        assert_eq!(state, prior);
    }
    assert!(provider
        .compute(Operation::Hyper {
            input: &[1.0, 2.0],
            weights: &[0.0],
            gated: true,
            scale: 1.0,
            output: &mut out
        })
        .is_none());
    assert_eq!(out, [6.0]);
    let mut view = provider.cells(expected, [1, 1, 1, 1]).unwrap();
    assert!(provider
        .append(&mut view, 0, 2, &[1, 2, 3, 4, 5, 6, 7])
        .is_some());
    assert!(provider
        .append(&mut view, 1, 1, &[11, 12, 13, 14])
        .is_none());
    assert!(provider
        .append(&mut view, 2, 1, &[11, 12, 13, 14])
        .is_some());
    let mut result = vec![];
    provider
        .select(&view, &[2, 0, 1, 0], Q8_BYTES, |i, k, v, x| {
            result.push((i, k[0], v[0], x[0]));
            Some(())
        })
        .unwrap();
    assert_eq!(
        result,
        [(2, 11, 12, 13), (0, 1, 2, 3), (1, 4, 5, 6), (0, 1, 2, 3)]
    );
    assert!(provider
        .select(&view, &[0, 3], 0, |_, _, _, _| panic!())
        .is_none());
    assert!(provider
        .select(&view, &[0], Q8_BYTES + 1, |_, _, _, _| panic!())
        .is_none());
    let mut state = [0];
    provider.restore(&view, &mut state).unwrap();
    assert_eq!(state, [14]);
    let mut board = provider.into_host();
    assert_eq!(board.charges[3].0.selected, 4);
    assert_eq!(board.charges[3].0.verified, 0);
    let mut corrupted = board.pages[0].2.borrow().bytes().to_vec();
    corrupted[0] ^= 1;
    board.external = Some(corrupted);
    let mut provider = Provider::activate(board, expected).unwrap();
    assert!(provider
        .select(&view, &[1], 0, |_, _, _, _| panic!())
        .is_none());
    let board = provider.into_host();
    assert_eq!(
        board.operations.iter().map(|op| op.1).collect::<Vec<_>>(),
        [true, true, true, false, false, false, false, false]
    );
    assert_eq!(board.calls, 2);
    assert_eq!(
        board.settled,
        [
            (Q8_BYTES, true),
            (0, true),
            (0, true),
            (0, false),
            (0, false)
        ]
    );
    assert!(board.charges.last().unwrap().0.verified > 0);
    let mut provider = Provider::activate(board, expected).unwrap();
    let valid = View {
        payload: Board::kappa(&data),
        offset: 0,
        profile: Profile::Symmetric,
    };
    provider.execute(valid).unwrap();
    provider.execute(valid).unwrap();
    let mut board = provider.into_host();
    assert!(board.settled.ends_with(&[(Q8_BYTES, true), (0, true)]));
    board.generation[0] ^= 1;
    let mut provider = Provider::activate(board, expected).unwrap();
    assert!(provider.apply(&projection).is_none());
    provider.execute(valid).unwrap();
    let mut board = provider.into_host();
    assert_eq!(board.settled.last(), Some(&(Q8_BYTES, true)));
    board.active.weights[0] ^= 1;
    let other = Board::kappa(&board.active.encode().unwrap());
    let mut rebound = Provider::activate(board, other).unwrap();
    assert!(rebound.apply(&projection).is_none());
    let mut board = rebound.into_host();
    assert_eq!(board.calls, 5);
    for grid in [
        prism_products::Grid::Explicit,
        prism_products::Grid::Indexed,
    ] {
        board.expert = (0..grid.bytes()).map(|i| i as u8).collect();
        board.expert[..2].copy_from_slice(&0x3c00u16.to_le_bytes());
        let input = View {
            payload: Board::kappa(&board.expert),
            offset: 0,
            profile: Profile::Expert(grid),
        };
        for quote in quotes {
            board.generation[0] ^= 1;
            board.offers = vec![quote];
            let mut engine = Provider::activate(board, other).unwrap();
            engine.execute(input).unwrap();
            engine.execute(input).unwrap();
            board = engine.into_host();
            assert!(board.settled.ends_with(&[(grid.bytes(), true), (0, true)]));
            let retained = board.take_projection(input).unwrap();
            board.retain_projection(retained);
        }
    }
    board.active.workers = 0;
    assert!(Provider::activate(board, expected).is_none());
    println!("Matched the Prism activation, verified one block, ran two sets of five inputs and all three operations, rejected invalid views and operands");
}
