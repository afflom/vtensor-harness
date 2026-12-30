// A trusted provider of exact arithmetic. The requested expression and its
// dependency order come from the admitted workload at link time.
struct App;
type Checked = Result<i128, &'static str>;

#[allow(dead_code)]
impl App {
    fn count(&self, xs: &[u8]) -> Checked {
        Ok(xs.len() as i128)
    }
    fn sum(&self, xs: &[u8]) -> Checked {
        // The sum of usize::MAX signed bytes fits in i128 on AArch64.
        Ok(xs.iter().map(|&x| i128::from(x as i8)).sum())
    }
    fn dot(&self, xs: &[u8], ys: &[u8]) -> Checked {
        if xs.len() != ys.len() {
            return Err("inconsistent coordinates");
        }
        // Even the largest addressable slice has fewer than 2^64 products
        // with magnitude at most 2^14. Only the later scalar ops can overflow.
        Ok(xs
            .iter()
            .zip(ys)
            .map(|(&x, &y)| i128::from(x as i8) * i128::from(y as i8))
            .sum())
    }
    fn multiply(&self, a: i128, b: i128) -> Checked {
        a.checked_mul(b).ok_or("numerical overflow")
    }
    fn subtract(&self, a: i128, b: i128) -> Checked {
        a.checked_sub(b).ok_or("numerical overflow")
    }
}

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
        let result = frame.evaluate(life, || Ok(observe!(self, samples.as_slice())))?;
        report!("VALUE {}", result);
        Ok(())
    }
    fn unbind(self) {}
}
