// Shared QEMU virt runtime. A linked model supplies its own configuration,
// request decoder and storage policy. Neither model files nor text are part
// of the runtime ABI. The two zero words are reserved for orderly unbind.
macro_rules! report {($($x:tt)*)=>{{use core::fmt::Write;let _=writeln!(crate::boot::Uart,$($x)*);}}}
#[path = "../../src/boot.rs"]
mod boot;
mod heap;
mod irq;
mod team;
const WORD: usize = size_of::<usize>();
const STRIDE: usize = App::STACK_BYTES.next_multiple_of(platform::STACK_ALIGNMENT);
const _: () = assert!(STRIDE > 0);
#[used]
#[link_section = ".prism.stack"]
static mut BOOT_STACK: [u8; STRIDE] = [0; STRIDE];
extern "C" {
    static __stack_top: u8;
}
const BOARD: (usize, *const u8, usize) = (
    platform::UART,
    core::ptr::addr_of!(__stack_top),
    WORD,
);

#[panic_handler]
fn panic(info: &core::panic::PanicInfo) -> ! {
    report!("{} {}", platform::FAULT, info.message());
    boot::halt()
}

trait Model: Sized {
    const CONFIG_BYTES: usize;
    const STACK_BYTES: usize;
    fn bind(config: &'static [u8], payload: &'static [u8]) -> Self;
    fn execute(
        &mut self,
        frame: &mut Frame,
        life: &mut lifecycle::State,
    ) -> Result<(), &'static str>;
    fn unbind(self);
}

use boot::receive;
fn field() -> usize {
    usize::from_le_bytes(core::array::from_fn(|_| receive()))
}

// A model can consume a frame incrementally. It cannot read into the
// following request. Drain rejected payloads before accepting a new frame.
struct Frame {
    remaining: usize,
    tag: usize,
}
impl Frame {
    // The runtime owns both state transitions for a whole numerical demand.
    // An error leaves Running intact so settlement takes the Reject edge.
    #[allow(dead_code)]
    fn evaluate<T>(
        &self,
        life: &mut lifecycle::State,
        run: impl FnOnce() -> Result<T, &'static str>,
    ) -> Result<T, &'static str> {
        life.begin_work();
        let value = run()?;
        life.confirm_work();
        Ok(value)
    }

    #[allow(dead_code)]
    fn collect_bytes(&mut self) -> Result<alloc::vec::Vec<u8>, &'static str> {
        let mut data = alloc::vec::Vec::new();
        data.try_reserve_exact(self.remaining)
            .map_err(|_| "capacity")?;
        data.resize_with(self.remaining, receive);
        self.remaining = 0;
        Ok(data)
    }
    #[allow(dead_code)]
    fn read(&mut self, dst: &mut [u8]) -> Result<(), &'static str> {
        if dst.len() > self.remaining {
            return Err("short input");
        }
        for b in dst.iter_mut() {
            *b = receive();
        }
        self.remaining -= dst.len();
        Ok(())
    }
    // Exclusive UART input and immutable, scoped access to the remaining
    // address space. A result cannot carry a reference into the lease.
    #[allow(dead_code)]
    fn borrow<T>(&mut self, n: usize, visit: impl FnOnce(&[u8]) -> T) -> Result<T, &'static str> {
        if n > self.remaining {
            return Err("short input");
        }
        if n == 0 {
            return Ok(visit(&[]));
        }
        if n > heap::page_capacity(1) || n > isize::MAX as usize {
            return Err("capacity");
        }
        let mut result = None;
        // SAFETY: the boot CPU exclusively leases n bytes above all live
        // allocations. Initialize the entire span before creating a slice.
        // No borrower outlives visit. The team joins before release.
        unsafe {
            heap::pinned(1, n - 1, n, |address, len| {
                for i in 0..len {
                    address.add(i).write(receive());
                }
                self.remaining -= len;
                result = Some(visit(core::slice::from_raw_parts(address, len)));
            });
        }
        Ok(result.unwrap())
    }
    fn discard(&mut self) {
        for _ in 0..self.remaining {
            receive();
        }
        self.remaining = 0;
    }
}

fn run(header: &'static [u8]) -> ! {
    use lifecycle::State;
    let end = usize::from_le_bytes(header.try_into().unwrap());
    let base = BOARD.1 as usize;
    // SAFETY: the loader seals the bank. The generated projection bounds
    // every count read before invoking the unaligned word primitive.
    let bank = platform::bank(base, end, App::CONFIG_BYTES, STRIDE, |address| {
        Some(usize::from_le(unsafe { (address as *const usize).read_unaligned() }))
    }).expect("invalid boot bank");
    // Only the admitted immutable range outputs can be borrowed here.
    let view = |range: core::ops::Range<usize>| unsafe {
        core::slice::from_raw_parts(range.start as *const u8, range.len())
    };
    unsafe { heap::init(bank.heap, end) };
    let ids = view(bank.affinities).as_chunks::<WORD>().0.iter()
        .map(|b| usize::from_le_bytes(*b));
    irq::init(view(bank.devices));
    report!("BOOT bank {} input_end {} secondary {} heap {} limit {}",
            base, bank.input, bank.secondary, bank.heap, end);
    team::init(ids, bank.secondary, STRIDE);
    let mut life = State::default();
    report!("PLATFORM {}",platform::ADDRESS);
    let mut model = App::bind(view(bank.configuration), view(bank.payload));
    let (lines,ports,bytes)=irq::footprint();
    report!("OWNERSHIP lines {} ports {} bitmap {}",lines,ports,bytes);
    life.activate();
    team::start();
    let mut requests = 0usize;
    loop {
        report!("READY {:?}", life);
        let mut frame = Frame {
            remaining: field(),
            tag: field(),
        };
        if frame.remaining == 0 && frame.tag == 0 {
            break;
        }
        life.open();
        let result = model.execute(&mut frame, &mut life);
        team::settle();
        if result.is_err() {
            frame.discard();
        }
        assert_eq!(frame.remaining, 0, "model left unread bytes");
        let event = life.settle(result.is_ok());
        if let Err(reason) = result {
            report!("REFUSAL {:?}", event);
            report!("REJECT {}", reason);
        }
        requests += 1;
        report!("SETTLED {} {:?}", requests, life);
    }
    team::stop();
    model.unbind();
    life.shutdown();
    report!("DONE requests {} state {:?}", requests, life);
    boot::halt()
}
