use core::cell::OnceCell;

use alloc::rc::Rc as Shared;
use prism_products::dispatch::{
    self, PacketClass, BF16, F32, IQ3_S, IQ3_XXS, Q4_K, Q5_K, Q6_K, Q8,
};
use reuse::{Key, Operator};
struct Packet<'a> {
    x: &'a [f32],
    keys: [OnceCell<Key>; dispatch::PACKET_CLASSES],
    // Scoped to the live packet, never cloned into the result index.
    terms: OnceCell<Vec<packed::Terms>>,
}
impl<'a> Packet<'a> {
    fn new(x: &'a [f32]) -> Self {
        assert!(x.iter().all(|v| v.is_finite()));
        Self {
            x,
            keys: core::array::from_fn(|_| OnceCell::new()),
            terms: OnceCell::new(),
        }
    }
    fn key(&self, fmt: u32, r: &mut resident::Receipt) -> &Key {
        let class = dispatch::packet(fmt);
        self.keys[class as usize].get_or_init(|| {
            if class != PacketClass::Plain {
                r.packets += 1;
            }
            match class {
                PacketClass::Plain => Key::Dense(Shared::new(self.x.to_vec())),
                PacketClass::Bfloat => Key::Dense(Shared::new(
                    self.x
                        .iter()
                        .map(|&v| half::bf16::from_f32(v).to_f32())
                        .collect(),
                )),
                PacketClass::Symmetric => Key::Eight(Shared::new(self.q())),
                PacketClass::Grouped => {
                    let blocks = self.groups();
                    r.groups += blocks.len();
                    Key::Grouped(Shared::new(blocks))
                }
            }
        })
    }
}
impl Weight {
    fn stride(self) -> usize {
        let size = self.len / (self.rows * self.count);
        assert_eq!(size * self.rows * self.count, self.len);
        size
    }
    pub fn get(self, s: &mut Store, row: Option<usize>) -> V {
        let (offset, n, len) = if let Some(i) = row {
            assert!(i < self.rows);
            (self.off + i * self.stride(), self.n, self.stride())
        } else {
            (self.off, self.n * self.rows, self.len)
        };
        let table = table::Table::bind(self.fmt, len, n);
        let mut v = V::with_capacity(n);
        s.table(self.disk, offset, len, row.is_none(), table, &mut v);
        assert_eq!(v.len(), n);
        v
    }
}

impl<'a> Packet<'a> {
    fn q(&self) -> Vec<packed::Packet> {
        use prism_products::*;
        let x = self.x;
        x.as_chunks::<Q8_WIDTH>()
            .0
            .iter()
            .map(|a| {
                let d = a.iter().fold(0f32, |m, v| m.max(v.abs())) / (i8::MAX as f32);
                let inv = if d == 0. { 0. } else { 1. / d };
                (
                    layout::scale(&half::f16::from_f32(d).to_bits().to_le_bytes()),
                    a.map(|v| libm::roundf(v * inv) as i8),
                )
            })
            .collect()
    }
    fn groups(&self) -> Vec<packed::Group> {
        use prism_products::*;
        let x = self.x;
        x.as_chunks::<LANES>()
            .0
            .iter()
            .map(|a| {
                let peak = a
                    .iter()
                    .copied()
                    .fold(0f32, |m, v| if v.abs() > m.abs() { v } else { m });
                let inv = if peak == 0. {
                    0.
                } else {
                    -(i8::MAX as f32) / peak
                };
                let codes = a.map(|v| libm::rintf(v * inv) as i8);
                packed::group(if inv == 0. { 0. } else { 1. / inv }, codes)
            })
            .collect()
    }
}

struct Operand {
    weight: Weight,
    through: usize,
}
struct Frontier<'a> {
    db: &'a mut Store,
    claims: demand::Claims,
    reserve: usize,
    history_charge: usize,
    composing: bool,
    capture: Vec<decode::Step>,
}
impl Drop for Frontier<'_> {
    fn drop(&mut self) {
        let available = self.product_budget();
        self.db.products.settle(available);
        self.db.arena.settle();
    }
}
impl<'a> Frontier<'a> {
    // All optional consumers draw on one provider budget. A reserved
    // transition becomes a history charge on confirmation, never both.
    fn product_budget(&self) -> usize {
        self.db
            .arena
            .discretionary()
            .saturating_sub(self.reserve)
            .saturating_sub(self.history_charge)
    }
    fn new(db: &'a mut Store) -> Self {
        Self {
            db,
            claims: Default::default(),
            reserve: context::position_workspace(),
            history_charge: 0,
            composing: false,
            capture: Vec::new(),
        }
    }
    // The table and projection APIs are the exclusive entry points to
    // ordered operand reads. Rows are gathered once per distinct index.
    fn table(&mut self, w: Weight, indices: &[usize]) -> Vec<V> {
        let (part, rows) = demand::Partition::indexed(indices.iter().copied());
        assert!(
            w.count == 1 && w.pitch == 0 && rows.last_key_value().is_none_or(|(&i, _)| i < w.rows)
        );
        let stride = w.stride();
        let mut values = vec![V::new(); rows.len()];
        #[cfg(target_os = "none")]
        self.db.realize(
            rows.keys().map(|&i| Weight {
                off: w.off + i * stride,
                len: stride,
                rows: 1,
                ..w
            }),
            self.reserve,
        );
        for (i, slot) in rows {
            self.claims.claim(w.off + i * stride);
            values[slot] = w.get(self.db, Some(i));
        }
        #[cfg(target_os = "none")]
        self.db.end_schedule();
        part.expand(values)
    }
    // One claim and demand charge per operand. Its actual consumer can
    // depend on an earlier projection, as for a routed down projection.
    fn plan<const N: usize>(
        &mut self,
        weights: [Weight; N],
        selection: demand::Selection,
        known: [Option<&[&Packet<'_>]>; N],
    ) -> [Operand; N] {
        // Consume the selection here. Neither the kernel nor its cache key
        // keeps a second address or the span of the other experts.
        let weights = weights.map(|w| {
            let (off, len) = selection.extent(w.off, w.len, w.count, w.pitch);
            Weight {
                off,
                len,
                count: 1,
                pitch: 0,
                ..w
            }
        });
        let parts = weights.map(|w| {
            self.claims.claim(w.off);
            (w.disk, w.off, w.len)
        });
        let mut ends = demand::boundaries(parts);
        // Never issue a speculative transfer through a product whose
        // activation has not been resolved yet (notably a routed down leg).
        for i in 1..N {
            let base = parts[i].1;
            if !self.composing
                && ends[i - 1] > base
                && self.db.products.contains(Operator::Matrix(base))
                && known[i].is_none_or(|packets| {
                    packets.iter().all(|p| {
                        let key = p.key(weights[i].fmt, &mut self.db.receipt);
                        self.db.products.ready(Operator::Matrix(base), key)
                    })
                })
            {
                for (earlier, end) in parts[..i].iter().zip(&mut ends[..i]) {
                    if earlier.0 == parts[i].0 && earlier.1 < base {
                        *end = (*end).min(base);
                    }
                }
            }
        }
        core::array::from_fn(|i| Operand {
            weight: weights[i],
            through: ends[i],
        })
    }
    // A composition owns all of its missing projections. Bind the exact
    // input partition once and borrow each partial table across its
    // compatible operands, including later uses of the same routed input.
    fn shared_affine<const N: usize>(
        &mut self,
        ops: [Operand; N],
        inputs: &[&Packet<'_>],
    ) -> [Vec<V>; N] {
        use packed::{Bound, Residues, Terms};
        use prism_products::LANES;
        let width = ops[0].weight.n;
        assert!(ops.iter().all(|op| op.weight.n == width));
        assert!(inputs.iter().all(|p| p.x.len() == width));
        let r = &mut self.db.receipt;
        let start = ticks();
        let keys: Vec<_> = inputs.iter().map(|p| p.key(ops[0].weight.fmt, r)).collect();
        let part = demand::Partition::new(keys.iter().copied());
        if inputs.len() > 1 {
            r.partitions += 1;
        }
        let bound: Vec<Vec<_>> = part
            .owners
            .iter()
            .map(|&i| {
                let Key::Grouped(blocks) = keys[i] else {
                    unreachable!()
                };
                let terms = inputs[i].terms.get_or_init(|| {
                    r.partial_built += blocks.len();
                    blocks.iter().map(Terms::new).collect()
                });
                r.partial_bound += N * blocks.len();
                blocks.iter().zip(terms).map(|(g, t)| Bound(g, t)).collect()
            })
            .collect();
        let src: Vec<_> = bound.iter().map(Vec::as_slice).collect();
        r.partial_ticks += ticks() - start;
        ops.map(|op| {
            let w = op.weight;
            let r = &mut self.db.receipt;
            r.partial_rows += src.len() * w.rows * (width / LANES);
            r.demands += inputs.len();
            r.consumers += src.len();
            r.required_bytes += w.stride() * w.rows * inputs.len();
            let projection = Self::projection(self.db, op, src.len());
            let out = match w.fmt {
                Q4_K => projection.packed::<Residues<Q4_K, Bound<'_>>>(LANES, &src),
                Q5_K => projection.packed::<Residues<Q5_K, Bound<'_>>>(LANES, &src),
                _ => unreachable!(),
            };
            part.expand(Self::checked(w, out))
        })
    }
    fn apply<const N: usize>(&mut self, ops: [Operand; N], inputs: &[&Packet<'_>]) -> [Vec<V>; N] {
        assert!(!inputs.is_empty());
        // Bind a correction only when all users share its complete integer
        // expression and the current provider can admit its live storage.
        if self.composing && ops.iter().all(|op| dispatch::affine(op.weight.fmt)) {
            let available = self
                .product_budget()
                .saturating_sub(self.db.products.charged);
            let blocks = ops[0].weight.n / prism_products::LANES;
            if packed::Terms::admit(
                ops.iter().map(|op| op.weight.rows),
                blocks,
                inputs.len(),
                available,
            ) {
                return self.shared_affine(ops, inputs);
            }
        }
        // Each codec partition belongs to this ordered input list, including
        // nonadjacent uses. Distinct reducers still receive distinct claims.
        let mut partitions: [Option<(demand::Partition, Vec<&Key>)>; dispatch::PACKET_CLASSES] =
            core::array::from_fn(|_| None);
        ops.map(|op| {
            let w = op.weight;
            assert!(inputs.iter().all(|p| p.x.len() == w.n));
            if let [one] = inputs {
                let key = one.key(w.fmt, &mut self.db.receipt);
                return self.contract(op, &[key], 1);
            }
            let (part, src) = partitions[dispatch::slot(w.fmt)].get_or_insert_with(|| {
                let keys: Vec<_> = inputs
                    .iter()
                    .map(|p| p.key(w.fmt, &mut self.db.receipt))
                    .collect();
                let part = demand::Partition::new(keys.iter().copied());
                let src = part.owners.iter().map(|&i| keys[i]).collect();
                self.db.receipt.partitions += 1;
                (part, src)
            });
            part.expand(self.contract(op, src, inputs.len()))
        })
    }
    fn contract(&mut self, op: Operand, src: &[&Key], uses: usize) -> Vec<V> {
        let w = op.weight;
        let bytes = w.len;
        let r = &mut self.db.receipt;
        r.demands += uses;
        r.consumers += src.len();
        r.required_bytes += bytes * uses;
        if self.composing {
            return self.evaluate(op, src);
        }
        self.resolve(Operator::Matrix(w.off), src, w.rows, bytes, |f, p| {
            f.evaluate(op, p)
        })
    }
    fn resolve<T: reuse::Value>(
        &mut self,
        base: Operator,
        src: &[&Key],
        rows: usize,
        bytes: usize,
        compute: impl FnOnce(&mut Self, &[&Key]) -> Vec<T>,
    ) -> Vec<T> {
        let db = &mut *self.db;
        // Collect only actual hits. In particular an all-miss batch uses
        // the original consumer slice, without allocating a second one.
        let mut hits = Vec::new();
        if db.products.contains(base) {
            for (index, &p) in src.iter().enumerate() {
                if let Some(value) = db.products.get::<T>(base, p) {
                    hits.push((index, value));
                }
            }
            match base {
                Operator::Matrix(_) | Operator::Observation(_) => db.receipt.reused += hits.len(),
                Operator::Mixture(_) => db.receipt.mixtures += hits.len(),
            }
            if hits.len() == src.len() {
                db.receipt.skipped_bytes += bytes;
                return hits.into_iter().map(|(_, v)| v).collect();
            }
        }
        let mut missing = Vec::with_capacity(if hits.is_empty() {
            0
        } else {
            src.len() - hits.len()
        });
        let inputs = if hits.is_empty() {
            src
        } else {
            let mut first = 0;
            for (i, _) in &hits {
                missing.extend_from_slice(&src[first..*i]);
                first = *i + 1;
            }
            missing.extend_from_slice(&src[first..]);
            &missing
        };
        let start = db.receipt.stream;
        let out = compute(self, inputs);
        assert_eq!(out.len(), inputs.len());
        let db = &mut *self.db;
        let cost = (db.receipt.stream - start) / inputs.len() as u64;
        for (&p, y) in inputs.iter().zip(&out) {
            assert_eq!(y.rows(), rows);
            let budget = db
                .arena
                .discretionary()
                .saturating_sub(self.reserve)
                .saturating_sub(self.history_charge);
            if db.products.retain(base, p, y, cost, budget, |size, ticks| {
                db.price.worth(size, ticks)
            }) {
                db.receipt.retained += 1;
            }
        }
        if hits.is_empty() {
            return out;
        }
        let mut hits = hits.into_iter().peekable();
        let mut computed = out.into_iter();
        let restored = (0..src.len())
            .map(|i| {
                if hits.peek().is_some_and(|(index, _)| *index == i) {
                    hits.next().unwrap().1
                } else {
                    computed.next().unwrap()
                }
            })
            .collect();
        assert!(hits.next().is_none() && computed.next().is_none());
        restored
    }
    fn projection(db: &mut Store, op: Operand, consumers: usize) -> projection::Projection<'_> {
        let Operand { weight: w, through } = op;
        let r = &mut db.receipt;
        r.projections += 1;
        r.streamed_bytes += w.len;
        projection::Projection {
            db,
            weight: w,
            through,
            consumers,
        }
    }
    fn evaluate(&mut self, op: Operand, src: &[&Key]) -> Vec<V> {
        use prism_products::*;
        let w = op.weight;
        let projection = Self::projection(self.db, op, src.len());
        let out = match w.fmt {
            F32 | BF16 => {
                let x: Vec<_> = src
                    .iter()
                    .map(|key| match key {
                        Key::Dense(x) => x.as_slice(),
                        _ => unreachable!(),
                    })
                    .collect();
                projection.dense(&x)
            }
            Q8 => {
                let q: Vec<_> = src
                    .iter()
                    .map(|key| match key {
                        Key::Eight(x) => x.as_slice(),
                        _ => unreachable!(),
                    })
                    .collect();
                projection.packed::<packed::Eight>(Q8_WIDTH, &q)
            }
            Q4_K | Q5_K | Q6_K | IQ3_XXS | IQ3_S => {
                let packs: Vec<_> = src
                    .iter()
                    .map(|key| match key {
                        Key::Grouped(x) => x.as_slice(),
                        _ => unreachable!(),
                    })
                    .collect();
                use packed::{Dictionary, Residues};
                match w.fmt {
                    Q4_K => projection.packed::<Residues<Q4_K>>(LANES, &packs),
                    Q5_K => projection.packed::<Residues<Q5_K>>(LANES, &packs),
                    Q6_K => projection.packed::<Residues<Q6_K>>(LANES, &packs),
                    IQ3_XXS => projection.packed::<Dictionary<false>>(LANES, &packs),
                    IQ3_S => projection.packed::<Dictionary<true>>(LANES, &packs),
                    _ => unreachable!(),
                }
            }
            _ => panic!("unsupported contraction"),
        };
        Self::checked(w, out)
    }
    fn checked(w: Weight, out: Vec<V>) -> Vec<V> {
        assert!(out
            .iter()
            .all(|v| v.len() == w.rows && v.iter().all(|f| f.is_finite())));
        out
    }
}

include!("projection.rs");
