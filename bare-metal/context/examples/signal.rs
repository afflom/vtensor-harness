struct App;
impl Model for App {
    const CONFIG_BYTES: usize = 0;
    // Same board stack reservation as the diskless matrix provider.
    const STACK_BYTES: usize = 1 << 16;
    fn bind(_: &'static [u8], payload: &'static [u8]) -> Self {
        assert!(payload.is_empty());
        report!("PROGRAM {}", PROGRAM);
        Self
    }
    fn execute(
        &mut self,
        frame: &mut Frame,
        life: &mut lifecycle::State,
    ) -> Result<(), &'static str> {
        if frame.tag != frame.remaining {
            return Err("sample count");
        }
        let samples = frame.collect_bytes()?;
        let result = frame.evaluate(life, || observe!(self, samples.as_slice()))?;
        report!("VALUE {}", result);
        Ok(())
    }
    fn unbind(self) {}
}
