// Exercise a foreign device claim before raising the requested worker signal.
struct App;
impl Model for App {
    const CONFIG_BYTES: usize = WORD;
    const STACK_BYTES: usize = platform::FRAME_STACK;
    fn bind(config: &'static [u8], _: &'static [u8]) -> Self {
        let distributor = usize::from_le_bytes(config.try_into().unwrap());
        let (address, id, trigger) = irq::ports().next().unwrap();
        let _device = irq::route(address, id, trigger);
        // The distributor's set-pending registers each address 32 lines.
        const GICD_ISPENDR: usize = 0x200;
        let bank = distributor + GICD_ISPENDR + size_of::<u32>() * (id / u32::BITS) as usize;
        unsafe { core::ptr::write_volatile(bank as *mut u32, 1 << (id % u32::BITS)) }
        assert!(!irq::observe(&irq::worker()));
        irq::notify(irq::redistributor(0));
        irq::park();
        report!("SETTLED device then worker");
        Self
    }
    fn execute(&mut self, _: &mut Frame, _: &mut lifecycle::State) -> Result<(), &'static str> {
        unreachable!()
    }
    fn unbind(self) {}
}
