//! The only board-specific operations are reset, an immutable boot bank and UART.
//! QEMU loads initialized sections directly into RAM. Neither guest uses semihosting.
use super::BOARD;
use core::{arch::global_asm, fmt, ptr};
#[cfg(target_arch = "arm")]
global_asm!(
    r#"
.syntax unified
.thumb
.section .vectors,"a"
.word __stack_top
.word reset
.rept 14
.word fault
.endr
.section .text.boot,"ax"
.global reset
.thumb_func
reset:
    ldr r0, =0xe000ed88
    ldr r1, =0x00f00000
    str r1, [r0]
    dsb
    isb
    b start
.thumb_func
fault:
    b fault
"#
);
#[cfg(target_arch = "aarch64")]
global_asm!(
    r#"
.section .text.boot,"ax"
.global reset
reset:
    ldr x0, =__stack_top
    mov sp, x0
    mov x0, #(3 << 20)
    msr cpacr_el1, x0
    isb
    bl start
"#
);

pub struct Uart;
impl Uart {
    pub fn init() {
        #[cfg(target_arch = "arm")]
        // CMSDK APB UART, TX enable.
        unsafe {
            ptr::write_volatile((BOARD.0 + 8) as *mut u32, 1)
        }
        #[cfg(target_arch = "aarch64")]
        // PL011 UARTEN and TXE.
        unsafe {
            ptr::write_volatile(
                (BOARD.0 + super::platform::CONTROL) as *mut u32,
                super::platform::TX,
            )
        }
    }
}
impl fmt::Write for Uart {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        #[cfg(target_arch = "arm")]
        let (status, full) = (4, 1);
        #[cfg(target_arch = "aarch64")]
        let (status, full) = (super::platform::FLAGS, super::platform::FULL);
        for b in s.bytes() {
            // Registers from the selected board profile, naturally aligned.
            unsafe {
                while ptr::read_volatile((BOARD.0 + status) as *const u32) & full != 0 {
                    core::hint::spin_loop()
                }
                ptr::write_volatile(BOARD.0 as *mut u32, b as u32)
            }
        }
        Ok(())
    }
}
pub fn halt() -> ! {
    loop {
        unsafe {
            core::arch::asm!("wfi", options(nomem, nostack));
        }
    }
}

#[no_mangle]
unsafe extern "C" fn start() -> ! {
    extern "C" {
        static mut __bss_start: u8;
        static mut __bss_end: u8;
    }
    let first = ptr::addr_of_mut!(__bss_start);
    ptr::write_bytes(
        first,
        0,
        ptr::addr_of_mut!(__bss_end) as usize - first as usize,
    );
    Uart::init();
    // No device or other CPU writes the input bank after reset.
    let bank = core::slice::from_raw_parts(BOARD.1 as *const u8, BOARD.2);
    super::run(bank)
}
