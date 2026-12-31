// An independent provider with an observable order-sensitive integer
// recurrence. Count physical acquisitions before any visible output.
use std::cell::Cell;
use std::panic::{catch_unwind, AssertUnwindSafe};
thread_local! {
    static READS: Cell<usize> = const { Cell::new(0) };
}
pub trait Coefficients: Sized {
    const BYTES: usize;
    const LANES: usize = 1;
    const GRID_GROUPS: usize = 0;
    type Sum: Default + Copy;
    type Input;
    fn prepare(bytes: &[u8]) -> Self;
    fn apply(&self, state: &mut Self::Sum, input: &Self::Input);
    fn finish(state: Self::Sum) -> f32;
    fn direct(bytes: &[u8], state: &mut Self::Sum, x: &Self::Input);
    fn paired(bytes: &[u8], state: &mut [Self::Sum; 2], x: [&Self::Input; 2]);
}
struct Observation(u16);
impl Coefficients for Observation {
    const BYTES: usize = size_of::<u16>();
    type Sum = u16;
    type Input = u16;
    fn prepare(bytes: &[u8]) -> Self {
        READS.set(READS.get() + 1);
        Self(u16::from_le_bytes(bytes.try_into().unwrap()))
    }
    fn apply(&self, state: &mut u16, input: &u16) {
        *state = state.rotate_left(1) ^ self.0.wrapping_mul(*input);
    }
    fn finish(state: u16) -> f32 {
        f32::from(!state)
    }
    fn direct(bytes: &[u8], state: &mut u16, x: &u16) {
        Self::prepare(bytes).apply(state, x)
    }
    fn paired(bytes: &[u8], state: &mut [u16; 2], x: [&u16; 2]) {
        let w = Self::prepare(bytes).0;
        for (s, a) in state.iter_mut().zip(x) {
            *s = s.rotate_left(1) ^ w.wrapping_mul(*a);
        }
    }
}
