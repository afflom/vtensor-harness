use core::cell::OnceCell;

// The lifetime of the borrow proves all consumers refer to the same activation.
// Each encoding is materialized at most once and cannot cross a state update.
struct Packet<'a> {
    x: &'a [f32],
    bfloat: OnceCell<V>,
    q8: OnceCell<Vec<packed::Packet>>,
    grouped: OnceCell<Vec<packed::Group>>,
}
impl<'a> Packet<'a> {
    fn new(x: &'a [f32]) -> Self {
        assert!(x.iter().all(|v| v.is_finite()));
        Self {
            x,
            bfloat: OnceCell::new(),
            q8: OnceCell::new(),
            grouped: OnceCell::new(),
        }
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
        let mut data = vec![0; len];
        s.fetch(self.disk, offset, &mut data, row.is_none());
        let half = |a: &[u8]| half::f16::from_le_bytes([a[0], a[1]]).to_f32();
        let v: V = match self.fmt {
            0 => data
                .chunks_exact(4)
                .map(|a| f32::from_le_bytes(a.try_into().unwrap()))
                .collect(),
            1 => data.chunks_exact(2).map(half).collect(),
            20 | 41 => {
                let alphabet = [
                    -127, -104, -83, -65, -49, -35, -22, -10, 1, 13, 25, 38, 53, 69, 89, 113,
                ];
                let mut v = V::with_capacity(n);
                for b in data.chunks_exact(18) {
                    let scale = half(b);
                    if self.fmt == 20 {
                        for shift in [0, 4] {
                            for &byte in &b[2..] {
                                v.push(scale * alphabet[((byte >> shift) & 15) as usize] as f32)
                            }
                        }
                    } else {
                        for &byte in &b[2..] {
                            for bit in 0..8 {
                                v.push(if byte & (1 << bit) == 0 {
                                    -scale
                                } else {
                                    scale
                                })
                            }
                        }
                    }
                }
                v
            }
            _ => panic!("table format {}", self.fmt),
        };
        assert_eq!(v.len(), n);
        v
    }
}

impl<'a> Packet<'a> {
    fn q(&self) -> &[packed::Packet] {
        use prism_products::*;
        let x = self.x;
        let packets = &self.q8;
        packets.get_or_init(|| {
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
        })
    }
    fn groups(&self) -> &[packed::Group] {
        use prism_products::*;
        let x = self.x;
        let groups = &self.grouped;
        groups.get_or_init(|| {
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
                    let sums: [i16; PARTS] = core::array::from_fn(|j| {
                        codes[j * (LANES / PARTS)..][..LANES / PARTS]
                            .iter()
                            .map(|&v| v as i16)
                            .sum()
                    });
                    (if inv == 0. { 0. } else { 1. / inv }, codes, sums)
                })
                .collect()
        })
    }
}

struct Frontier<'a> {
    db: &'a mut Store,
    claims: demand::Claims,
}
impl<'a> Frontier<'a> {
    fn new(db: &'a mut Store) -> Self {
        Self {
            db,
            claims: Default::default(),
        }
    }
    // The table and projection APIs are the exclusive entry points to
    // ordered operand reads. Rows are gathered once per distinct index.
    fn table(&mut self, w: Weight, indices: &[usize]) -> Vec<V> {
        assert!(indices.iter().all(|&i| i < w.rows));
        let part = demand::Partition::new(indices.iter().copied());
        let values = part
            .owners
            .iter()
            .enumerate()
            .map(|(j, &i)| {
                self.claims.claim(w.off + indices[i] * w.stride());
                self.db.arena.demand(
                    w.off + indices[i] * w.stride(),
                    w.stride(),
                    part.multiplicity(j),
                );
                w.get(self.db, Some(indices[i]))
            })
            .collect();
        part.expand(values)
    }
    fn project(&mut self, w: Weight, expert: usize, inputs: &[&Packet<'_>]) -> Vec<V> {
        use prism_products::*;
        assert!(!inputs.is_empty() && expert < w.count);
        assert!(inputs.iter().all(|p| p.x.len() == w.n));
        let base = w.expert_base(expert);
        self.claims.claim(base);
        let part = demand::Partition::new(inputs.iter().map(|p| demand::Exact(p.x)));
        let src: Vec<_> = part.owners.iter().map(|&i| inputs[i]).collect();
        let stride = w.stride();
        let db = &mut *self.db;
        db.arena.demand(base, stride * w.rows, inputs.len());
        let r = &mut db.receipt;
        r.demands += inputs.len();
        r.consumers += src.len();
        r.projections += 1;
        r.required_bytes += stride * w.rows * inputs.len();
        r.streamed_bytes += stride * w.rows;
        r.packets += src
            .iter()
            .filter(|p| match w.fmt {
                8 => p.q8.get().is_none(),
                12 | 13 | 14 | 18 | 21 => p.grouped.get().is_none(),
                30 => p.bfloat.get().is_none(),
                _ => false,
            })
            .count();
        let projection = projection::Projection {
            db,
            weight: w,
            base,
            consumers: src.len(),
        };
        let out = match w.fmt {
            0 | 30 => {
                let x: Vec<&[f32]> = src
                    .iter()
                    .map(|p| {
                        if w.fmt == 0 {
                            p.x
                        } else {
                            p.bfloat
                                .get_or_init(|| {
                                    p.x.iter()
                                        .map(|&v| half::bf16::from_f32(v).to_f32())
                                        .collect()
                                })
                                .as_slice()
                        }
                    })
                    .collect();
                projection.dense(&x)
            }
            8 => {
                let q: Vec<_> = src.iter().map(|p| p.q()).collect();
                projection.packed::<packed::Eight>(Q8_WIDTH, &q)
            }
            12 | 13 | 14 | 18 | 21 => {
                let packs: Vec<_> = src.iter().map(|p| p.groups()).collect();
                use packed::{Dictionary, Residues};
                match w.fmt {
                    12 => projection.packed::<Residues<12>>(LANES, &packs),
                    13 => projection.packed::<Residues<13>>(LANES, &packs),
                    14 => projection.packed::<Residues<14>>(LANES, &packs),
                    18 => projection.packed::<Dictionary<false>>(LANES, &packs),
                    21 => projection.packed::<Dictionary<true>>(LANES, &packs),
                    _ => unreachable!(),
                }
            }
            _ => panic!("unsupported contraction"),
        };
        assert!(out
            .iter()
            .all(|v| v.len() == w.rows && v.iter().all(|f| f.is_finite())));
        part.expand(out)
    }
}

include!("projection.rs");
