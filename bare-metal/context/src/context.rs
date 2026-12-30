//! Immutable, independently verifiable context extents. Only the directory,
//! active KV groups, live causal state and incomplete tail are mandatory.
use super::*;
use alloc::collections::BTreeMap;
use half::f16;
pub const SECTOR: usize = 512;
pub const KV: usize = ATTENTION_GROUPS * ATTENTION_D;
pub const ROW: usize = 2 * KV;
pub const TILE: usize = PAGE / (ATTENTION_IDX * size_of::<f32>());
#[derive(Clone, Copy, Default, Debug)]
pub struct Address {
    pub offset: usize,
    pub digest: [u8; 32],
}
#[derive(Default)]
pub struct Stats {
    pub reads: usize,
    pub writes: usize,
    pub received: usize,
    pub sent: usize,
    pub index_resident: usize,
    pub index_fetches: usize,
}
pub struct Archive {
    device: virt::Drive,
    pub cursor: usize,
    pub stats: Stats,
    workspace_pages: usize,
}
impl Archive {
    pub fn new() -> Self {
        Self {
            device: virt::Drive::new(1),
            cursor: 0,
            stats: Stats::default(),
            workspace_pages: position_workspace().div_ceil(PAGE),
        }
    }
    fn key(kind: &str, layer: usize, ordinal: usize, data: &[u8]) -> [u8; 32] {
        let mut h = blake3::Hasher::new();
        h.update(PLAN.as_bytes());
        h.update(kind.as_bytes());
        for x in [layer, ordinal, data.len()] {
            h.update(&x.to_le_bytes());
        }
        h.update(data);
        *h.finalize().as_bytes()
    }
    pub fn put(&mut self, kind: &str, layer: usize, id: usize, mut bytes: Vec<u8>) -> Address {
        let address = Address {
            offset: self.cursor,
            digest: Self::key(kind, layer, id, &bytes),
        };
        bytes.resize(bytes.len().next_multiple_of(SECTOR), 0);
        let end = self
            .cursor
            .checked_add(bytes.len())
            .expect("context device overflow");
        assert!(end <= self.device.capacity(), "context volume full");
        for block in bytes.chunks_mut(PAGE) {
            self.device.write(self.cursor, block);
            self.cursor += block.len();
        }
        self.stats.writes += 1;
        self.stats.sent += bytes.len();
        address
    }
    pub fn get(
        &mut self,
        kind: &str,
        layer: usize,
        id: usize,
        address: Address,
        length: usize,
    ) -> Vec<u8> {
        let n = length.checked_next_multiple_of(SECTOR).unwrap();
        assert!(
            address.offset % SECTOR == 0
                && n > 0
                && address.offset.checked_add(n).unwrap() <= self.cursor
        );
        let mut data = vec![0; n];
        for (i, block) in data.chunks_mut(PAGE).enumerate() {
            self.device.read(address.offset + i * PAGE, block)
        }
        data.truncate(length);
        assert_eq!(
            address.digest,
            Self::key(kind, layer, id, &data),
            "context identity mismatch"
        );
        self.stats.reads += 1;
        self.stats.received += n;
        data
    }
    pub fn open_head(&mut self, address: Address, length: usize) -> Vec<u8> {
        self.cursor = address
            .offset
            .checked_add(length.next_multiple_of(SECTOR))
            .unwrap();
        assert!(self.cursor <= self.device.capacity());
        let bytes = self.get("checkpoint", 0, 0, address, length);
        self.cursor = address.offset;
        bytes
    }
}

#[derive(Default)]
pub struct History {
    // Ordered by causal group. A restored group keeps its address, so
    // losing residency for a second time requires no second disk write.
    pub live: BTreeMap<usize, Vec<f16>>,
    pub stored: Vec<Option<Address>>,
    pub count: usize,
}
impl History {
    pub fn push(&mut self, group: usize, key: &[f16], value: &[f16]) {
        assert_eq!((key.len(), value.len()), (KV, KV));
        let id = self.count / group;
        if self.count % group == 0 {
            assert_eq!(id, self.stored.len());
            self.stored.push(None);
            assert!(self
                .live
                .insert(id, Vec::with_capacity(group * ROW))
                .is_none());
        }
        let slot = self.live.get_mut(&id).unwrap();
        slot.extend_from_slice(key);
        slot.extend_from_slice(value);
        self.count += 1
    }
    pub fn row(&self, group: usize, pos: usize) -> (&[f16], &[f16]) {
        assert!(pos < self.count);
        let offset = pos % group * ROW;
        self.live[&(pos / group)][offset..offset + ROW].split_at(KV)
    }
    // After selection live contains precisely the visible groups and
    // the pending tail. The map's order is the causal order.
    pub fn rows(&self) -> impl Iterator<Item = (&[f16], &[f16])> {
        self.live
            .values()
            .flat_map(|group| group.chunks_exact(ROW))
            .map(|row| row.split_at(KV))
    }
    // A query-free position has no attention read. Leave prior groups
    // untouched. Seal only a new overflow group, never the partial tail.
    fn defer(&mut self, db: &mut Archive, layer: usize, group: usize, keep: usize) {
        if self.count % group == 0 && self.live.len() > keep {
            let id = self.count / group - 1;
            let rows = self.live.remove(&id).unwrap();
            self.seal(db, layer, id, group, rows);
        }
    }
    pub fn seal(
        &mut self,
        db: &mut Archive,
        layer: usize,
        id: usize,
        group: usize,
        rows: Vec<f16>,
    ) {
        assert_eq!(rows.len(), group * ROW);
        if self.stored[id].is_none() {
            let bytes = rows.iter().flat_map(|x| x.to_le_bytes()).collect();
            self.stored[id] = Some(db.put("kv", layer, id, bytes));
        }
    }
    pub fn select(&mut self, db: &mut Archive, layer: usize, group: usize, desired: &[usize]) {
        let complete = self.count / group;
        assert!(
            desired.windows(2).all(|w| w[0] < w[1]) && desired.last().is_none_or(|&i| i < complete)
        );
        let retire: Vec<_> = self
            .live
            .keys()
            .copied()
            .filter(|&id| id < complete && desired.binary_search(&id).is_err())
            .collect();
        for id in retire {
            let rows = self.live.remove(&id).unwrap();
            self.seal(db, layer, id, group, rows);
        }
        for &id in desired {
            if !self.live.contains_key(&id) {
                let addr = self.stored[id].expect("missing context group");
                let bytes = db.get("kv", layer, id, addr, group * ROW * size_of::<f16>());
                let data = bytes
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|b| f16::from_le_bytes(*b))
                    .collect();
                self.live.insert(id, data);
            }
        }
        assert_eq!(
            self.live.len(),
            desired.len() + usize::from(self.count % group != 0)
        );
    }
}

// Every sparse query scores every index key in causal order. Keep the
// exact typed representation across scans. A persisted tile owns its
// archive address even when a verified resident copy is available.
pub struct Tile {
    rows: V,
    address: Option<Address>,
}
impl Tile {
    pub fn archived(a: Address) -> Self {
        Self {
            rows: Vec::new(),
            address: Some(a),
        }
    }
    pub fn persist(&mut self, db: &mut Archive, layer: usize, id: usize) -> Address {
        *self.address.get_or_insert_with(|| {
            assert_eq!(self.rows.len(), TILE * ATTENTION_IDX);
            let data = self.rows.iter().flat_map(|x| x.to_le_bytes()).collect();
            db.put("index", layer, id, data)
        })
    }
}
#[derive(Default)]
pub struct Index {
    pub tiles: Vec<Tile>,
    pub tail: Vec<V>,
}
impl Index {
    pub fn len(&self) -> usize {
        self.tiles.len() * TILE + self.tail.len()
    }
    pub fn push(&mut self, db: &mut Archive, layer: usize, visible: usize, key: V) {
        assert_eq!(key.len(), ATTENTION_IDX);
        self.tail.push(key);
        if self.len() > visible {
            while self.tail.len() >= TILE {
                let mut rows = Vec::with_capacity(TILE * ATTENTION_IDX);
                for key in self.tail.drain(..TILE) {
                    rows.extend_from_slice(&key);
                }
                let mut tile = Tile {
                    rows,
                    address: None,
                };
                if !db.keep_tile() {
                    tile.persist(db, layer, self.tiles.len());
                    tile.rows = Vec::new();
                }
                self.tiles.push(tile);
            }
        }
    }
    // The query is an observation of this state, never part of the
    // causal successor. Without it no historical tile needs to be read.
    pub fn resolve(
        &mut self,
        db: &mut Archive,
        layer: usize,
        history: &mut History,
        query: Option<&[f32]>,
        factor: f32,
    ) {
        let group = COMPRESSION[layer];
        let keep = ATTENTION_TOP / group;
        assert_eq!(history.count / group, self.len());
        if self.len() <= keep {
            return;
        }
        let Some(q) = query else {
            history.defer(db, layer, group, keep);
            return;
        };
        assert!(!q.is_empty() && q.len() % ATTENTION_IDX == 0);
        let mut winners = selection::Winners::new(keep);
        self.visit(db, layer, |k| {
            winners.offer(
                q.chunks_exact(ATTENTION_IDX)
                    .map(|query| {
                        query.iter().zip(k).map(|(a, b)| a * b).sum::<f32>().max(0.) * factor
                    })
                    .sum(),
            );
        });
        let ids = winners.causal(self.len());
        history.select(db, layer, group, &ids);
    }
    pub fn visit(&mut self, db: &mut Archive, layer: usize, mut eval: impl FnMut(&[f32])) {
        for (id, tile) in self.tiles.iter_mut().enumerate() {
            if tile.rows.is_empty() {
                db.stats.index_fetches += 1;
                let bytes = db.get(
                    "index",
                    layer,
                    id,
                    tile.address.unwrap(),
                    TILE * ATTENTION_IDX * size_of::<f32>(),
                );
                if !db.keep_tile() {
                    let mut key = [0.; ATTENTION_IDX];
                    for row in bytes.chunks_exact(size_of_val(&key)) {
                        for (x, b) in key.iter_mut().zip(row.as_chunks::<4>().0) {
                            *x = f32::from_le_bytes(*b);
                        }
                        eval(&key);
                    }
                    continue;
                }
                tile.rows = bytes
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .map(|b| f32::from_le_bytes(*b))
                    .collect();
            } else {
                db.stats.index_resident += 1;
            }
            for key in tile.rows.chunks_exact(ATTENTION_IDX) {
                eval(key);
            }
        }
        for key in &self.tail {
            eval(key)
        }
    }
}

// Estimate live scalar storage from actual operand shapes. A routed operand
// contributes only its selected experts. Respect allocator size classes.
pub(crate) fn position_workspace() -> usize {
    STAGES
        .iter()
        .map(|&(i, _, _)| {
            let mut bytes = H * STREAMS * size_of::<f32>();
            // Optional factorizations are charged when their users resolve.
            for &binding in BINDINGS[i].iter().filter(|&&n| n != 0) {
                let w = LINKED[binding - 1];
                let uses = if w.count > 1 { SLOT } else { 1 };
                bytes += uses
                    * ((w.rows * size_of::<f32>()).next_power_of_two()
                        + (w.n * size_of::<f32>()).next_power_of_two());
            }
            bytes
        })
        .max()
        .unwrap()
}
pub fn batch() -> usize {
    (virt::page_capacity(PAGE) * PAGE / position_workspace()).max(1)
}
impl Archive {
    // Protect the modeled workspace for the next position and one
    // archive transfer. The board heap and weight arena share RAM.
    fn keep_tile(&self) -> bool {
        virt::page_capacity(PAGE) > self.workspace_pages
    }
    pub fn device_capacity(&self) -> usize {
        self.device.capacity()
    }
}
