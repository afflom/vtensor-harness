// Physical ABI for a disjoint, synchronously joined assignment.
// The generated projection owns the shape, traversal and lifetimes.
mod projection {
    use super::*;
    use core::cell::UnsafeCell;

    struct Assignment<'a, S> {
        output: &'a [Vec<UnsafeCell<f32>>],
        state: &'a [UnsafeCell<S>],
        width: usize,
    }
    // SAFETY: the only parallel caller is the generated team::run scope.
    // A row is claimed once. Only its lane borrows that lane's state,
    // and neither borrow escapes the join. No worker changes a Vec.
    unsafe impl<S: Send> Sync for Assignment<'_, S> {}
    impl<S> Assignment<'_, S> {
        #[inline(always)]
        unsafe fn write(&self, column: usize, row: usize, value: f32) {
            unsafe { self.output[column][row].get().write(value) }
        }
        #[inline(always)]
        unsafe fn with_lane(&self, lane: usize, run: impl FnOnce(&mut [S])) {
            if self.width == 0 {
                return run(&mut []);
            }
            let cells = &self.state[lane * self.width..][..self.width];
            // UnsafeCell is transparent. The subrange was assigned only to
            // this lane and its exclusive borrow ends before reassignment.
            run(unsafe { core::slice::from_raw_parts_mut(cells.as_ptr().cast_mut().cast(), cells.len()) });
        }
    }
    // Remove the cell wrapper only after ownership returns from team::run.
    // The f32 allocation and its capacity are unchanged.
    fn recover(column: Vec<UnsafeCell<f32>>) -> V {
        let mut cells = core::mem::ManuallyDrop::new(column);
        unsafe { V::from_raw_parts(cells.as_mut_ptr().cast(), cells.len(), cells.capacity()) }
    }
    // Materialized columns escape. A reducing consumer borrows the
    // ordered output only between the join and the next row assignment.
    pub(super) enum Delivery<'a> {
        Columns,
        Reduce(usize, &'a mut dyn FnMut(usize, &[f32])),
    }
    pub(super) struct Projection<'a> {
        pub db: &'a mut Store,
        pub weight: Weight,
        pub through: usize,
        pub consumers: usize,
    }

    include!("../.local/system/execution.rs");

    impl Projection<'_> {
        pub fn packed<C: packed::Coefficients>(self, inputs: &[&[C::Input]]) -> Vec<V>
        where
            C::Sum: Send,
            C::Input: Sync,
        {
            self.consume::<C>(inputs, Delivery::Columns)
        }
        pub fn contract<C: packed::Coefficients>(
            self,
            inputs: &[&Key],
            view: impl Fn(&Key) -> &[C::Input],
        ) -> Vec<V>
        where
            C::Sum: Send,
            C::Input: Sync,
        {
            if let [input] = inputs {
                return self.packed::<C>(&[view(input)]);
            }
            let packets: Vec<_> = inputs.iter().map(|x| view(x)).collect();
            self.packed::<C>(&packets)
        }
    }
}
