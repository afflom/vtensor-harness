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
struct Board {
    active: Activation,
    data: [u8; Q8_BYTES],
    calls: usize,
    settled: Vec<(usize, bool)>,
}
impl Host for Board {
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
        (root == self.active.weights
            && view.offset == 0
            && matches!(view.profile, Profile::Symmetric))
        .then_some(&self.data)
    }
    fn dispatch(&mut self, _: View, prepared: &Prepared, workers: u32) -> Option<()> {
        assert_eq!(workers, self.active.workers);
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
fn main() {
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
        calls: 0,
        settled: vec![],
    };
    let mut provider = Provider::activate(board, expected).unwrap();
    provider.execute(view).unwrap();
    let mut corrupted = view;
    corrupted.payload[0] ^= 1;
    assert!(provider.execute(corrupted).is_none());
    assert!(provider
        .execute(View {
            offset: u64::MAX,
            ..view
        })
        .is_none());
    let mut board = provider.into_host();
    assert_eq!(board.calls, 1);
    assert_eq!(board.settled, [(Q8_BYTES, true), (0, false), (0, false)]);
    board.active.workers = 0;
    assert!(Provider::activate(board, expected).is_none());
    println!("Matched the Prism activation, verified one block, ran five inputs and rejected altered views");
}
