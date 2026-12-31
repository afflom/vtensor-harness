// Qualification transport only. Both targets lend the same immutable slices
// to the emitted kernel and return raw float bits in request order.
#![deny(unsafe_op_in_unsafe_fn)]
use disclosed::{Activation, Expert, Grid, Matrix, LANES};
use physical::{contract, Consumer};
use std::cell::RefCell;

// Same row, distinct private activations. A late non-finite projection
// must not suppress any independent output in either consumer order.
fn refusals(matrix: Matrix, input: &[Activation], expected: &[f32]) {
    let mut bad: Vec<_> = input
        .iter()
        .map(|x| Activation {
            codes: x.codes,
            scale: x.scale,
        })
        .collect();
    bad.last_mut().unwrap().scale = f32::NAN;
    for reverse in [false, true] {
        let mut good = vec![0.; expected.len()];
        let mut refused = good.clone();
        let mut pair = [
            Consumer {
                input,
                output: &mut good,
                rejected: false,
            },
            Consumer {
                input: &bad,
                output: &mut refused,
                rejected: false,
            },
        ];
        if reverse {
            pair.reverse();
        }
        contract(matrix, &mut pair).unwrap();
        assert_eq!(pair[0].rejected, reverse);
        assert_eq!(pair[1].rejected, !reverse);
        assert!(good
            .iter()
            .zip(expected)
            .all(|(a, b)| a.to_bits() == b.to_bits()));
    }
}

#[derive(Default)]
struct Trial {
    data: Vec<u8>,
    command: Vec<u32>,
    result: Vec<f32>,
    codes: Vec<Vec<[i8; LANES]>>,
    view: Option<(Grid, usize, usize)>,
}
thread_local! {static TRIAL: RefCell<Trial> = RefCell::default();}

impl Trial {
    fn run(&mut self) {
        let mut args = self.command.iter().map(|&x| x as usize);
        let first = args.next().unwrap();
        if self.view.is_none() {
            let width = first;
            let stride = args.next().unwrap();
            let mut routes = Vec::new();
            while let Some(n) = args.next() {
                routes.push(args.by_ref().take(n).collect::<Vec<_>>());
            }
            let data = &self.data;
            let (grid, rows, codes, reference) = include!("fixture.rs");
            self.codes = codes;
            self.result = reference;
            self.view = Some((grid, rows, stride));
            return;
        }
        let (grid, rows, stride) = self.view.unwrap();
        let matrix = Matrix {
            grid,
            bytes: &self.data[first * stride..][..stride],
        };
        let codes = &self.codes;
        let inputs: Vec<Vec<_>> = include!("activation.rs");
        self.result.resize(rows * args.len(), 0.);
        let mut consumers: Vec<_> = args
            .zip(self.result.chunks_exact_mut(rows))
            .map(|(i, output)| Consumer {
                input: &inputs[i],
                output,
                rejected: false,
            })
            .collect();
        contract(matrix, &mut consumers).unwrap();
        assert!(consumers.iter().all(|c| !c.rejected));
    }
}

#[cfg(target_arch = "wasm32")]
mod browser {
    use super::*;
    #[no_mangle]
    pub extern "C" fn reserve(n: usize) -> *mut u8 {
        TRIAL.with_borrow_mut(|t| {
            t.data.resize(n, 0);
            t.data.as_mut_ptr()
        })
    }
    #[no_mangle]
    pub extern "C" fn command(n: usize) -> *mut u32 {
        TRIAL.with_borrow_mut(|t| {
            t.command.resize(n, 0);
            t.command.as_mut_ptr()
        })
    }
    #[no_mangle]
    pub extern "C" fn run() -> *const f32 {
        TRIAL.with_borrow_mut(|t| {
            t.run();
            t.result.as_ptr()
        })
    }
    #[no_mangle]
    pub extern "C" fn length() -> usize {
        TRIAL.with_borrow(|t| t.result.len())
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn main() -> std::io::Result<()> {
    use std::io::{Read, Write};
    let mut input = std::io::stdin().lock();
    let mut output = std::io::stdout().lock();
    let word = |reader: &mut dyn Read| -> std::io::Result<usize> {
        let mut buf = [0; size_of::<u32>()];
        reader.read_exact(&mut buf)?;
        Ok(u32::from_le_bytes(buf) as usize)
    };
    let mut t = Trial::default();
    t.data.resize(word(&mut input)?, 0);
    input.read_exact(&mut t.data)?;
    loop {
        let n = word(&mut input)?;
        if n == 0 {
            return Ok(());
        }
        t.command.resize(n, 0);
        for x in &mut t.command {
            *x = word(&mut input)? as u32;
        }
        t.run();
        output.write_all(&u32::try_from(t.result.len()).unwrap().to_le_bytes())?;
        for x in &t.result {
            output.write_all(&x.to_le_bytes())?;
        }
        output.flush()?;
    }
}
