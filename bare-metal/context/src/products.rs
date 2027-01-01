use core::cell::OnceCell;

use alloc::rc::Rc as Shared;
use prism_products::dispatch::{self, PacketClass};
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
    fn key(&self, class: PacketClass, r: &mut resident::Receipt) -> &Key {
        self.keys[class as usize].get_or_init(|| self.materialize(class, r))
    }
}
include!("../.local/system/keys.rs");
impl Weight {
    fn kernel(self) -> Program {
        self.program.expect("unlinked contraction")
    }
    pub fn get(self, s: &mut Store, row: Option<usize>) -> V {
        let (offset, n, len) = if let Some(i) = row {
            assert!(i < self.rows);
            (self.off + i * self.stride, self.n, self.stride)
        } else {
            (self.off, self.n * self.rows, self.len)
        };
        let table = self.scalar.expect("unbound scalar operand");
        let mut v = V::with_capacity(n);
        s.table(self.disk, offset, len, row.is_none(), table, &mut v);
        assert_eq!(v.len(), n);
        v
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
include!("../.local/system/resolution.rs");
impl<'a> Frontier<'a> {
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
        let stride = w.stride;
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
                        let key = p.key(weights[i].kernel().class(), &mut self.db.receipt);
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
}
include!("../.local/system/cohort.rs");

include!("projection.rs");

impl Key {
    fn dense_view(&self) -> &[f32] {
        let Key::Dense(x) = self else {
            panic!("invalid scalar packet")
        };
        x
    }
    fn eight_view(&self) -> &[packed::Packet] {
        let Key::Eight(x) = self else {
            panic!("invalid symmetric packet")
        };
        x
    }
    fn grouped_view(&self) -> &[packed::Group] {
        let Key::Grouped(x) = self else {
            panic!("invalid grouped packet")
        };
        x
    }
}
include!("../.local/system/joins.rs");
