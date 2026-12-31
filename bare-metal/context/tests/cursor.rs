#![allow(dead_code, unused_variables, unused_mut)]
use std::cell::Cell;
thread_local! { static OBSERVED:Cell<Option<i128>>=const {Cell::new(None)}; }
macro_rules! report {
    ("PROGRAM {}", $v:expr) => {{}};
    ("VALUE {}", $v:expr) => {{
        assert!(OBSERVED.replace(Some($v)).is_none());
    }};
}
mod heap {
    pub fn page_capacity(_: usize) -> usize {
        usize::MAX
    }
}
mod lifecycle {
    #[derive(Default)]
    pub struct State(pub bool);
    impl State {
        pub fn begin_work(&mut self) {
            assert!(!self.0);
            self.0 = true;
        }
        pub fn confirm_work(&mut self) {
            assert!(self.0);
            self.0 = false;
        }
    }
}
struct Frame<'a> {
    bytes: &'a [u8],
    tag: usize,
    remaining: usize,
    reads: usize,
    borrowed: usize,
}
impl Frame<'_> {
    fn read(&mut self, dst: &mut [u8]) -> Result<(), &'static str> {
        assert_eq!(dst.len(), 1);
        if self.reads == self.bytes.len() {
            return Err("interrupted");
        }
        dst[0] = self.bytes[self.reads];
        self.reads += 1;
        self.remaining -= 1;
        Ok(())
    }
    fn borrow<T>(
        &mut self,
        n: usize,
        use_bytes: impl FnOnce(&[u8]) -> T,
    ) -> Result<T, &'static str> {
        assert_eq!(n, self.bytes.len());
        self.borrowed += n;
        self.remaining -= n;
        Ok(use_bytes(self.bytes))
    }
}
trait Model {
    const CONFIG_BYTES: usize;
    const STACK_BYTES: usize;
    fn bind(_: &'static [u8], _: &'static [u8]) -> Self;
    fn execute(
        &mut self,
        frame: &mut Frame,
        life: &mut lifecycle::State,
    ) -> Result<(), &'static str>;
    fn unbind(self);
}
type Run = fn(&mut Frame, &mut lifecycle::State) -> Result<(), &'static str>;
fn check(run: Run, bytes: &[u8], n: usize, result: Result<i128, &'static str>, borrowed: usize) {
    let mut f = Frame {
        bytes,
        tag: n,
        remaining: n,
        reads: 0,
        borrowed: 0,
    };
    let mut l = lifecycle::State::default();
    let disposition = run(&mut f, &mut l);
    assert_eq!(disposition, result.map(|_| ()));
    assert_eq!(l.0, result.is_err());
    assert_eq!(OBSERVED.replace(None), result.ok());
    assert_eq!(f.borrowed, borrowed);
    assert_eq!(f.reads + f.borrowed + f.remaining, n);
    if result.is_ok() {
        assert_eq!(f.remaining, 0);
    }
}
#[test]
fn sharing_and_causality() {
    let bytes: Vec<_> = (u8::MIN..=u8::MAX).collect();
    for n in 0..=bytes.len() {
        let xs = &bytes[..n];
        let values: Vec<i128> = xs.iter().map(|x| *x as i8 as i128).collect();
        let variation = values
            .iter()
            .enumerate()
            .map(|(i, x)| values[i + 1..].iter().map(|y| (x - y).pow(2)).sum::<i128>())
            .sum();
        let energy = (1..=n)
            .map(|i| values[..i].iter().sum::<i128>().pow(2))
            .sum();
        let sum = values.iter().sum::<i128>();
        check(variation::run, xs, n, Ok(variation), 0);
        check(energy::run, xs, n, Ok(energy), 0);
        check(
            dependent::run,
            xs,
            n,
            Ok(values.iter().map(|x| x - sum).sum()),
            n,
        );
        check(duplicate::run, xs, n, Ok(0), 0);
        check(extent::run, xs, n, Ok(n as i128), 0);
    }
}
#[test]
fn effect_refusal() {
    let xs = [127; i128::BITS as usize];
    check(product::run, &xs, xs.len(), Err("numerical overflow"), 0);
    for n in 0..xs.len() {
        check(energy::run, &xs[..n], xs.len(), Err("interrupted"), 0);
    }
}
