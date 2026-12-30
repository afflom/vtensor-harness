// Drive a real GIC in a diskless test guest. The requested worker
// doorbell is raised only by the other source's acknowledgement.
use core::sync::atomic::{AtomicUsize, Ordering};

static ACK: AtomicUsize = AtomicUsize::new(0);

fn complete(address: usize) {
    assert_eq!(ACK.swap(address, Ordering::AcqRel), 0);
    irq::notify(irq::redistributor(0));
}

struct App;
impl Model for App {
    const CONFIG_BYTES: usize = WORD;
    const STACK_BYTES: usize = 1 << 16;
    fn bind(config: &'static [u8], _: &'static [u8]) -> Self {
        let distributor = usize::from_le_bytes(config.try_into().unwrap());
        let (address, id, trigger) = irq::ports().next().unwrap();
        irq::route(address, id, trigger, complete);
        // The distributor's set-pending registers each address 32 lines.
        const GICD_ISPENDR: usize = 0x200;
        let bank = distributor + GICD_ISPENDR + size_of::<u32>() * (id / u32::BITS) as usize;
        unsafe { core::ptr::write_volatile(bank as *mut u32, 1 << (id % u32::BITS)) }
        irq::park();
        assert_eq!(ACK.load(Ordering::Acquire), address);
        report!("SETTLED device then worker");
        Self
    }
    fn execute(&mut self, _: &mut Frame, _: &mut lifecycle::State) -> Result<(), &'static str> {
        unreachable!()
    }
    fn unbind(self) {}
}
