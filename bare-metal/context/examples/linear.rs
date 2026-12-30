// A model without GGUF, a tokenizer or a context volume. Each frame is a
// signed byte vector followed by a stream of matrices. Only the current
// layer and its input and output vectors need to fit. Results are exact i64.
use alloc::vec::Vec;
use core::sync::atomic::{AtomicBool, AtomicI64, Ordering::Relaxed};

struct App;
fn buffer<T: Default>(n: usize) -> Result<Vec<T>, &'static str> {
    let mut values = Vec::new();
    values.try_reserve_exact(n).map_err(|_| "capacity")?;
    values.resize_with(n, T::default);
    Ok(values)
}
impl Model for App {
    const CONFIG_BYTES: usize = 0;
    // Stack budget for this linked kernel, independent of input shape.
    const STACK_BYTES: usize = 1 << 16;
    fn bind(_: &'static [u8], payload: &'static [u8]) -> Self {
        assert!(payload.is_empty());
        Self
    }
    fn execute(
        &mut self,
        frame: &mut Frame,
        life: &mut lifecycle::State,
    ) -> Result<(), &'static str> {
        let columns = frame.tag;
        if columns == 0 || columns >= frame.remaining {
            return Err("invalid input width");
        }
        let mut row = buffer::<AtomicI64>(columns)?;
        for x in &mut row {
            let mut value = [0];
            frame.read(&mut value)?;
            *x.get_mut() = i8::from_le_bytes(value) as i64;
        }
        while frame.remaining != 0 {
            let mut shape = [0; WORD];
            frame.read(&mut shape)?;
            let rows = usize::from_le_bytes(shape);
            let size = rows.checked_mul(row.len()).ok_or("shape overflow")?;
            if size == 0 || size > frame.remaining {
                return Err("invalid matrix");
            }
            let mut weights = buffer(size)?;
            frame.read(&mut weights)?;
            let next = buffer::<AtomicI64>(rows)?;
            let overflow = AtomicBool::new(false);
            frame.evaluate(life, || {
                team::run(rows, |_, range| {
                    for i in range {
                        let w = &weights[i * row.len()..][..row.len()];
                        let value = w.iter().zip(&row).try_fold(0i64, |sum, (&weight, x)| {
                            sum.checked_add((weight as i8 as i64).checked_mul(x.load(Relaxed))?)
                        });
                        match value {
                            Some(v) => next[i].store(v, Relaxed),
                            None => overflow.store(true, Relaxed),
                        }
                    }
                });
                if overflow.into_inner() {
                    return Err("numerical overflow");
                }
                Ok(())
            })?;
            row = next;
        }
        report!("VALUES {:?}", row);
        Ok(())
    }
    fn unbind(self) {}
}
