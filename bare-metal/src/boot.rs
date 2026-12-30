//! ABI boundary between the admitted physical entries and the Rust runtime.
//! The generated processor owns reset, serial port access and quiescence.
use core::fmt;
extern "C" {
    fn prism_transmit(byte: u32);
    fn prism_receive() -> u32;
    fn prism_halt() -> !;
}
pub struct Uart;
impl fmt::Write for Uart {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        for b in s.bytes() {
            unsafe { prism_transmit(b.into()) }
        }
        Ok(())
    }
}
pub fn receive() -> u8 {
    let word = unsafe { prism_receive() };
    word.try_into().expect("UART receive fault")
}
pub fn halt() -> ! {
    unsafe { prism_halt() }
}
#[no_mangle]
unsafe extern "C" fn start() -> ! {
    // Only the primary entry reaches this boundary. The loader has sealed
    // the immutable, length-checked boot bank at the linked stack boundary.
    super::run(core::slice::from_raw_parts(super::BOARD.1, super::BOARD.2))
}
