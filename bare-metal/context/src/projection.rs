// Each worker owns its scratch and claims whole rows. All consumers of
// the same coefficient block stay together on one CPU.
mod projection {
    use super::*;
    use core::cell::UnsafeCell;
    struct Targets<S> {
        columns: Vec<*mut f32>,
        scratch: Vec<UnsafeCell<Vec<S>>>,
    }
    // The storage is private to stream(). It cannot move or change size
    // during run(). Each lane uses one scratch vector and only writes the
    // rows it has claimed. Readers cannot access outputs before the join.
    unsafe impl<S: Send> Sync for Targets<S> {}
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
    impl<S> Targets<S> {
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
                let scratch = unsafe { &mut *self.scratch[lane].get() };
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
    pub(super) struct Projection<'a> {
        pub db: &'a mut Store,
        pub weight: Weight,
        pub base: usize,
        pub through: usize,
        pub consumers: usize,
    }
    impl Projection<'_> {
        fn stream<S: Send + Default + Copy>(
            self,
            width: usize,
            unit: usize,
            scratch: usize,
            kernel: impl Fn(&[u8], &mut [S], Row<'_>) + Sync,
        ) -> Vec<V> {
            let w = self.weight;
            let stride = w.stride();
            assert_eq!(w.n % width, 0);
            assert_eq!(stride, w.n / width * unit);
            let mut out: Vec<V> = (0..self.consumers).map(|_| vec![0.; w.rows]).collect();
            let targets = Targets {
                columns: out.iter_mut().map(|v| v.as_mut_ptr()).collect(),
                scratch: (0..team::width().min(w.rows))
                    .map(|_| UnsafeCell::new(vec![S::default(); scratch]))
                    .collect(),
            };
            let mut next = 0;
            let mut cost = 0;
            self.db
                .rows(w.disk, self.base, stride, w.rows, self.through, |strip| {
                    assert_eq!(strip.len() % stride, 0);
                    let rows = strip.len() / stride;
                    assert!(rows <= w.rows - next);
                    let start = ticks();
                    targets.apply(strip, stride, next, &kernel);
                    cost += ticks() - start;
                    next += rows;
                });
            assert_eq!(next, w.rows);
            drop(targets);
            let count = w.rows * self.consumers;
            let blocks = count * (w.n / width);
            let r = &mut self.db.receipt;
            r.blocks += blocks;
            r.prepared += w.rows * (w.n / width);
            r.stream += cost;
            let record = r.formats.entry(w.fmt).or_default();
            record.0 += count;
            record.1 += blocks;
            record.2 += cost;
            out
        }
        pub fn packed<C: packed::Coefficients>(self, width: usize, inputs: &[&[C::Input]]) -> Vec<V>
        where
            C::Sum: Send,
            C::Input: Sync,
        {
            assert_eq!(self.consumers, inputs.len());
            assert!(inputs.iter().all(|x| x.len() == self.weight.n / width));
            if C::GRID_GROUPS != 0 {
                let groups = self.weight.rows * (self.weight.n / width) * C::GRID_GROUPS;
                if inputs.len() == 1 {
                    self.db.receipt.direct_groups += groups;
                } else {
                    self.db.receipt.shared_groups += groups;
                }
            }
            self.stream::<C::Sum>(width, C::BYTES, inputs.len(), |row, sums, output| {
                packed::contract::<C>(row, inputs, sums);
                for (i, &s) in sums.iter().enumerate() {
                    output.write(i, C::finish(s));
                }
            })
        }
        pub fn dense(self, inputs: &[&[f32]]) -> Vec<V> {
            let w = self.weight;
            assert_eq!(self.consumers, inputs.len());
            let bytes = if w.fmt == prism_products::dispatch::F32 {
                size_of::<f32>()
            } else {
                size_of::<half::bf16>()
            };
            self.stream::<f32>(w.n, w.n * bytes, w.n, |row, weights, output| {
                if w.fmt == prism_products::dispatch::F32 {
                    for (v, b) in weights.iter_mut().zip(row.as_chunks::<4>().0) {
                        *v = f32::from_le_bytes(*b);
                    }
                } else {
                    for (v, b) in weights.iter_mut().zip(row.as_chunks::<2>().0) {
                        *v = half::bf16::from_le_bytes(*b).to_f32();
                    }
                }
                for (i, &input) in inputs.iter().enumerate() {
                    output.write(
                        i,
                        weights
                            .iter()
                            .zip(input)
                            .map(|(a, b)| f64::from(a * b))
                            .sum::<f64>() as f32,
                    );
                }
            })
        }
    }
}
