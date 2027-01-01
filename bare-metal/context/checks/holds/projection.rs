// Each worker owns its scratch and claims whole rows. All consumers of
// the same coefficient block stay together on one CPU.
mod projection {
    use super::*;
    use core::cell::UnsafeCell;
    struct Targets<'a, S> {
        columns: Vec<*mut f32>,
        scratch: Vec<UnsafeCell<&'a mut [S]>>,
    }
    // The storage is private to stream(). It cannot move or change size
    // during run(). Each lane uses one scratch vector and only writes the
    // rows it has claimed. Readers cannot access outputs before the join.
    unsafe impl<S: Send> Sync for Targets<'_, S> {}
    struct Row<'a> {
        columns: &'a [*mut f32],
        index: usize,
    }
    impl Row<'_> {
        #[inline(always)]
        fn write(&self, j: usize, value: f32) {
            unsafe {
                self.columns[j].add(self.index).write(value);
            }
        }
    }
    impl<S> Targets<'_, S> {
        fn apply(
            &self,
            strip: &[u8],
            stride: usize,
            first: usize,
            kernel: &(impl Fn(&[u8], &mut [S], Row<'_>) + Sync),
        ) where
            S: Send,
        {
            team::run(strip.len() / stride, |lane, range| {
                let scratch: &mut [S] = if self.scratch.is_empty() {
                    &mut []
                } else {
                    // The partition is disjoint and borrowed until all lanes join.
                    unsafe { &mut *self.scratch[lane].get() }
                };
                for i in range {
                    let row = &strip[i * stride..][..stride];
                    kernel(
                        row,
                        scratch,
                        Row {
                            columns: &self.columns,
                            index: first + i,
                        },
                    );
                }
            })
        }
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
    impl Projection<'_> {
        fn stream<S: Send + Default + Copy>(
            self,
            width: usize,
            unit: usize,
            scratch: usize,
            mut delivery: Delivery<'_>,
            kernel: impl Fn(&[u8], &mut [S], Row<'_>) + Sync,
        ) -> Vec<V> {
            let w = self.weight;
            let stride = w.stride;
            assert_eq!(w.n % width, 0);
            assert_eq!(stride, w.n / width * unit);
            let bound = match delivery {
                Delivery::Columns => w.rows,
                Delivery::Reduce(window, _) => {
                    assert_eq!(self.consumers, 1);
                    assert!(window > 0 && window <= w.rows);
                    window
                }
            };
            let chunk = bound.checked_mul(stride).unwrap();
            let mut out: Vec<V> = (0..self.consumers).map(|_| vec![0.; bound]).collect();
            let states = team::width().min(bound).checked_mul(scratch).unwrap();
            let mut backing = vec![S::default(); states];
            let targets = Targets {
                columns: out.iter_mut().map(|v| v.as_mut_ptr()).collect(),
                scratch: if scratch == 0 {
                    Vec::new()
                } else {
                    backing
                        .chunks_exact_mut(scratch)
                        .map(UnsafeCell::new)
                        .collect()
                },
            };
            let mut next = 0;
            let mut cost = 0;
            self.db
                .rows(w.disk, w.off, stride, w.rows, self.through, |strip| {
                    assert_eq!(strip.len() % stride, 0);
                    for part in strip.chunks(chunk) {
                        let rows = part.len() / stride;
                        assert!(rows <= w.rows - next);
                        let index = if matches!(delivery, Delivery::Columns) { next } else { 0 };
                        let start = ticks();
                        targets.apply(part, stride, index, &kernel);
                        cost += ticks() - start;
                        if let Delivery::Reduce(_, consume) = &mut delivery {
                            // All writers have joined. Borrow from the same
                            // raw capability without invalidating it on reuse.
                            let values = unsafe {
                                core::slice::from_raw_parts(targets.columns[0], rows)
                            };
                            consume(next, values);
                        }
                        next += rows;
                    }
                });
            assert_eq!(next, w.rows);
            drop(targets);
            let count = w.rows * self.consumers;
            // Receipt units for a scalar table are whole projected rows.
            let units = if width == 1 { 1 } else { w.n / width };
            let blocks = count * units;
            let r = &mut self.db.receipt;
            r.blocks += blocks;
            r.prepared += w.rows * units;
            r.stream += cost;
            let record = r.formats.entry(w.fmt).or_default();
            record.0 += count;
            record.1 += blocks;
            record.2 += cost;
            out
        }
        pub fn packed<C: packed::Coefficients>(self, inputs: &[&[C::Input]]) -> Vec<V>
        where
            C::Sum: Send,
            C::Input: Sync,
        {
            self.consume::<C>(inputs, Delivery::Columns)
        }
        pub fn consume<C: packed::Coefficients>(
            self,
            inputs: &[&[C::Input]],
            delivery: Delivery<'_>,
        ) -> Vec<V>
        where
            C::Sum: Send,
            C::Input: Sync,
        {
            let width = C::LANES;
            assert_eq!(self.consumers, inputs.len());
            let plan = packed::RowPlan::bind(inputs, self.weight.n / width);
            if C::GRID_GROUPS != 0 {
                let groups = self.weight.rows * (self.weight.n / width) * C::GRID_GROUPS;
                if inputs.len() == 1 {
                    self.db.receipt.direct_groups += groups;
                } else {
                    self.db.receipt.shared_groups += groups;
                }
            }
            self.stream::<C::Sum>(width, C::BYTES, plan.workspace(), delivery, |row, sums, output| {
                plan.execute::<C>(row, sums, |i, value| output.write(i, value));
            })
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
