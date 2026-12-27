//! Chromium host for the same resident route trial as the native harness.
#[path = "measure-consequences.rs"]
mod trial;
use std::{cell::RefCell, time::Duration};

#[link(wasm_import_module = "host")]
extern "C" {
    fn millis() -> f64;
}
struct Instant(f64);
impl Instant {
    fn now() -> Self {
        // SAFETY: the only import is performance.now(), with no memory arguments.
        Self(unsafe { millis() })
    }
    fn elapsed(&self) -> Duration {
        Duration::from_secs_f64((Self::now().0 - self.0) / 1000.)
    }
}
thread_local! {
    static INPUT:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
    static REPORT:RefCell<String>=const{RefCell::new(String::new())};
}
#[no_mangle]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|v| {
        v.resize(len, 0);
        v.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn run(width: usize, stride: usize) -> *const u8 {
    let s = INPUT.with_borrow(|v| trial::measure(v, width, stride));
    REPORT.with_borrow_mut(|r| {
        *r = s;
        r.as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn length() -> usize {
    REPORT.with_borrow(String::len)
}
