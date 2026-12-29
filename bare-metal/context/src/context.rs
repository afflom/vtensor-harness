//! Immutable, independently verifiable context extents. Only the directory,
//! active KV groups, incomplete tail and live causal state need to be in RAM.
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
}
pub struct Archive {
    device: virt::Drive,
    pub cursor: usize,
    pub stats: Stats,
}
impl Archive {
    pub fn new() -> Self {
        Self {
            device: virt::Drive::new(1),
            cursor: 0,
            stats: Stats::default(),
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

// The query must still rank every earlier index key. Scan immutable tiles
// once in order. Keep only the tail in memory after attention becomes sparse.
#[derive(Default)]
pub struct Index {
    pub tiles: Vec<Address>,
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
                let bytes = self
                    .tail
                    .drain(..TILE)
                    .flatten()
                    .flat_map(|x| x.to_le_bytes())
                    .collect();
                self.tiles
                    .push(db.put("index", layer, self.tiles.len(), bytes));
            }
        }
    }
    pub fn visit(&self, db: &mut Archive, layer: usize, mut eval: impl FnMut(&[f32])) {
        let mut key = [0.; ATTENTION_IDX];
        for (id, &address) in self.tiles.iter().enumerate() {
            let data = db.get(
                "index",
                layer,
                id,
                address,
                TILE * ATTENTION_IDX * size_of::<f32>(),
            );
            for row in data.chunks_exact(size_of_val(&key)) {
                for (x, b) in key.iter_mut().zip(row.as_chunks::<4>().0) {
                    *x = f32::from_le_bytes(*b)
                }
                eval(&key);
            }
        }
        for key in &self.tail {
            eval(key)
        }
    }
}

// Estimate live scalar storage from actual operand shapes. A routed operand
// contributes only its selected experts. Respect allocator size classes.
pub fn batch() -> usize {
    let workspace = STAGES
        .iter()
        .map(|&(i, _, _)| {
            let mut bytes = H * STREAMS * size_of::<f32>();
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
        .unwrap();
    (virt::page_capacity(PAGE) * PAGE / workspace).max(1)
}
impl Archive {
    pub fn device_capacity(&self) -> usize {
        self.device.capacity()
    }
}
