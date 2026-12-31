//! Immutable, independently verifiable context extents. Only the directory,
//! active KV groups, live causal state and incomplete tail are mandatory.
use super::*;
use alloc::collections::BTreeMap;
#[allow(unused_parens)]
mod score {
    include!("../.local/system/score.rs");
    include!("../.local/system/pull.rs");
}
use half::f16;
include!("../.local/system/storage.rs");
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
// One exclusive issuer borrows the transport buffer until the device has
// completed each write. The logical digest excludes transport padding.
#[derive(Default)]
pub struct Demand {
    pub bytes: usize,
    pub largest: usize,
}
impl Demand {
    pub fn add(&mut self, count: usize, length: usize) -> Option<()> {
        if count != 0 {
            let stride = length.checked_next_multiple_of(SECTOR)?;
            self.largest = self.largest.max(stride);
            self.bytes = self.bytes.checked_add(stride.checked_mul(count)?)?;
        }
        Some(())
    }
}

pub struct Outbound<'a> {
    db: &'a mut Archive,
    buffer: &'a mut [u8],
    hash: blake3::Hasher,
    start: usize,
    used: usize,
    left: usize,
}
impl Outbound<'_> {
    #[inline]
    pub fn extend<const N: usize>(&mut self, bytes: [u8; N]) {
        self.extend_from_slice(&bytes);
    }
    #[inline]
    pub fn extend_from_slice(&mut self, mut data: &[u8]) {
        self.left = self.left.checked_sub(data.len()).expect("extent exceeded");
        while !data.is_empty() {
            let n = (self.buffer.len() - self.used).min(data.len());
            self.buffer[self.used..self.used + n].copy_from_slice(&data[..n]);
            self.used += n;
            data = &data[n..];
            if self.used == self.buffer.len() {
                self.submit();
            }
        }
    }
    fn submit(&mut self) {
        self.hash.update(&self.buffer[..self.used]);
        let width = self.used.next_multiple_of(SECTOR);
        self.buffer[self.used..width].fill(0);
        self.db
            .device
            .write(self.db.cursor, &mut self.buffer[..width]);
        self.db.cursor += width;
        self.db.stats.sent += width;
        self.used = 0;
    }
    pub fn finish(mut self) -> Address {
        assert_eq!(self.left, 0);
        if self.used != 0 {
            self.submit();
        }
        self.db.stats.writes += 1;
        Address {
            offset: self.start,
            digest: *self.hash.finalize().as_bytes(),
        }
    }
}

impl Archive {
    pub fn reserve(&self, demand: &Demand) -> Result<Vec<u8>, &'static str> {
        if self
            .cursor
            .checked_add(demand.bytes)
            .is_none_or(|end| end > self.device.capacity())
        {
            return Err("context volume full");
        }
        let limit = PAGE.min(self.device.max_read()).min(demand.largest);
        #[cfg(target_os = "none")]
        let limit = limit.min(virt::page_capacity(1));
        let n = limit / SECTOR * SECTOR;
        if n == 0 {
            return Err("capacity");
        }
        let mut buffer = Vec::new();
        buffer.try_reserve_exact(n).map_err(|_| "capacity")?;
        buffer.resize(n, 0);
        Ok(buffer)
    }
    pub fn begin<'a>(
        &'a mut self,
        buffer: &'a mut [u8],
        kind: &str,
        layer: usize,
        id: usize,
        length: usize,
    ) -> Outbound<'a> {
        assert!(!buffer.is_empty() && buffer.len() % SECTOR == 0);
        assert!(self
            .cursor
            .checked_add(length.next_multiple_of(SECTOR))
            .is_some_and(|n| n <= self.device.capacity()));
        let hash = Self::prefix(kind, layer, id, length);
        Outbound {
            start: self.cursor,
            db: self,
            buffer,
            hash,
            left: length,
            used: 0,
        }
    }
}

impl Archive {
    pub fn new() -> Self {
        Self {
            device: virt::Drive::new(CONTEXT_DRIVE),
            cursor: 0,
            stats: Stats::default(),
            workspace_pages: position_workspace().div_ceil(PAGE),
        }
    }
    fn prefix(kind: &str, layer: usize, ordinal: usize, length: usize) -> blake3::Hasher {
        let mut h = blake3::Hasher::new();
        h.update(PLAN.as_bytes());
        h.update(kind.as_bytes());
        for x in [layer, ordinal, length] {
            h.update(&x.to_le_bytes());
        }
        h
    }
    fn key(kind: &str, layer: usize, ordinal: usize, data: &[u8]) -> [u8; 32] {
        let mut h = Self::prefix(kind, layer, ordinal, data.len());
        h.update(data);
        *h.finalize().as_bytes()
    }
    fn store<const N: usize>(
        &mut self,
        kind: &str,
        layer: usize,
        id: usize,
        words: impl ExactSizeIterator<Item = [u8; N]>,
    ) -> Address {
        let length = words.len().checked_mul(N).unwrap();
        let mut demand = Demand::default();
        demand.add(1, length).expect("extent overflow");
        let mut buffer = self.reserve(&demand).expect("active archive grant");
        self.write(&mut buffer, kind, layer, id, words)
    }
    pub fn write<const N: usize>(
        &mut self,
        buffer: &mut [u8],
        kind: &str,
        layer: usize,
        id: usize,
        words: impl ExactSizeIterator<Item = [u8; N]>,
    ) -> Address {
        let length = words.len().checked_mul(N).unwrap();
        let mut out = self.begin(buffer, kind, layer, id, length);
        for word in words {
            out.extend(word);
        }
        out.finish()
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
        let boundary = self.cursor;
        self.cursor = address
            .offset
            .checked_add(length.next_multiple_of(SECTOR))
            .unwrap();
        assert!(self.cursor <= self.device.capacity());
        let bytes = self.get("checkpoint", 0, 0, address, length);
        // On initial mount the private copy relinquishes its terminal
        // footer. An interior restore must never revoke newer extents.
        self.cursor = boundary.max(address.offset);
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
        self.append(group, key.iter().copied(), value.iter().copied());
    }
    pub fn append(
        &mut self, group: usize, key: impl ExactSizeIterator<Item = f16>,
        value: impl ExactSizeIterator<Item = f16>,
    ) {
        assert_eq!((key.len(), value.len()), (KV, KV));
        let id = self.count / group;
        if self.count % group == 0 {
            assert_eq!(id, self.stored.len());
            self.stored.push(None);
            assert!(self
                .live
                .insert(id, Vec::with_capacity(group.checked_mul(ROW).unwrap()))
                .is_none());
        }
        let slot = self.live.get_mut(&id).unwrap();
        slot.extend(key);
        slot.extend(value);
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
            self.stored[id] = Some(db.store("kv", layer, id, rows.iter().map(|x| x.to_le_bytes())));
        }
    }
    fn fetch(&self, db: &mut Archive, layer: usize, id: usize, group: usize) -> Vec<f16> {
        let addr = self.stored[id].expect("missing context group");
        let bytes = db.get("kv", layer, id, addr, group * ROW * size_of::<f16>());
        bytes
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| f16::from_le_bytes(*b))
            .collect()
    }
    // Selection has resolved the sparse domain already. A complete traversal
    // may still contain archived groups after restoration. Borrow in causal
    // order and keep only what the shared provider can admit.
    pub fn observe(
        &mut self,
        db: &mut Archive,
        layer: usize,
        group: usize,
        complete: bool,
        mut apply: impl FnMut(&[f16], &[f16]),
    ) {
        if !complete || self.live.len() == self.stored.len() {
            for (k, v) in self.rows() {
                apply(k, v)
            }
            return;
        }
        for id in 0..self.stored.len() {
            let mut fetched = None;
            let rows = if let Some(rows) = self.live.get(&id) {
                rows
            } else {
                fetched.insert(self.fetch(db, layer, id, group))
            };
            for row in rows.chunks_exact(ROW) {
                let (k, v) = row.split_at(KV);
                apply(k, v);
            }
            if let Some(rows) = fetched {
                if db.keep_tile() {
                    self.live.insert(id, rows);
                }
            }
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
                let data = self.fetch(db, layer, id, group);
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
    pub(crate) rows: V,
    pub(crate) address: Option<Address>,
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
            db.store("index", layer, id, self.rows.iter().map(|x| x.to_le_bytes()))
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
        let keep = selection::retained(group, ATTENTION_TOP);
        assert_eq!(history.count / group, self.len());
        if self.len() <= keep {
            return;
        }
        let Some(q) = query else {
            history.defer(db, layer, group, keep);
            return;
        };
        assert!(!q.is_empty() && q.len() % ATTENTION_IDX == 0);
        let count = self.len();
        let scores = self.project(db, layer, |k| {
            assert_eq!(k.len(), ATTENTION_IDX);
            score::pull(q, k, factor)
        });
        let ids = selection::causal(scores, count, keep);
        history.select(db, layer, group, &ids);
    }
    // The rank program pulls each score directly from its physical view.
    // A nonresident tile owns its bytes only until the iterator advances.
    pub fn project<'a, T: 'a>(
        &'a mut self,
        db: &'a mut Archive,
        layer: usize,
        eval: impl Fn(&[f32]) -> T + Copy + 'a,
    ) -> impl Iterator<Item = T> + 'a {
        let tiles = self
            .tiles
            .iter_mut()
            .enumerate()
            .flat_map(move |(id, tile)| {
                let mut temporary = None;
                if tile.rows.is_empty() {
                    db.stats.index_fetches += 1;
                    let bytes = db.get(
                        "index",
                        layer,
                        id,
                        tile.address.unwrap(),
                        TILE * ATTENTION_IDX * size_of::<f32>(),
                    );
                    if db.keep_tile() {
                        tile.rows = bytes
                            .as_chunks::<{ size_of::<f32>() }>()
                            .0
                            .iter()
                            .map(|b| f32::from_le_bytes(*b))
                            .collect();
                    } else {
                        temporary = Some(bytes);
                    }
                } else {
                    db.stats.index_resident += 1;
                }
                (0..TILE).map(move |slot| {
                    let first = slot * ATTENTION_IDX;
                    if let Some(bytes) = &temporary {
                        let words = bytes.as_chunks::<{ size_of::<f32>() }>().0;
                        let key: [f32; ATTENTION_IDX] =
                            core::array::from_fn(|i| f32::from_le_bytes(words[first + i]));
                        eval(&key)
                    } else {
                        eval(&tile.rows[first..][..ATTENTION_IDX])
                    }
                })
            });
        tiles.chain(self.tail.iter().map(move |key| eval(key)))
    }
}

// Derived from the linked live roles, shapes and selected multiplicities.
// Physical capacity changes as the state, archive and resident products grow.
pub(crate) const fn position_workspace() -> usize {
    OBSERVE_WORKSPACE
}
include!("../.local/system/grants.rs");

#[cfg(target_os = "none")]
fn resources() -> Result<(usize, usize), &'static str> {
    // One unleased contiguous suffix. A transfer must still fit alongside
    // the live numerical region. The owner excludes nested pins here.
    Ok((virt::page_capacity(1), PAGE))
}
#[cfg(target_os = "none")]
pub fn capacity() -> usize {
    let bytes = virt::page_capacity(1).saturating_sub(PAGE);
    bytes.checked_div(position_workspace()).unwrap_or(CONTEXT).min(CONTEXT)
}
#[cfg(target_os = "linux")]
fn resources() -> Result<(usize, usize), &'static str> {
    // Numerical allocations use the process allocator, not the independently
    // provisioned page directory. MemAvailable is a snapshot, not a lease.
    let input = std::fs::read_to_string("/proc/meminfo").map_err(|_| "memory inventory")?;
    let bytes = input.lines()
        .find_map(|line| line.strip_prefix("MemAvailable:"))
        .and_then(|v| v.trim().strip_suffix(" kB"))
        .and_then(|n| n.parse::<usize>().ok())
        .and_then(|n| n.checked_mul(1024))
        .ok_or("memory inventory")?;
    Ok((bytes, 0))
}
// Upper envelope of the newly disclosed persistent effects. The emitted
// successor program chooses the lifetimes, guards, widths and scalar types.
// The provider prices physical allocations, including a co-live replacement.
struct Growth {
    start: usize,
    end: usize,
    feedback: usize,
    bytes: usize,
}
impl Growth {
    fn charge<T>(&mut self, count: usize, width: usize) -> Option<()> {
        let extent = platform::charge(width.checked_mul(size_of::<T>())?)?;
        self.bytes = self.bytes.checked_add(count.checked_mul(extent)?)?;
        Some(())
    }
    fn window(&mut self, past: usize, width: usize) -> Option<()> {
        // Inputs are pushed before eviction. A split/truncated producer
        // retains its original capacity. A replay clone can be narrower.
        let writes = (self.end - self.start).checked_add(self.feedback)?;
        let held = writes.min(past.checked_add(1)?);
        self.charge::<f32>(held, width)?;
        self.charge::<V>(1, held)
    }
    fn groups(&mut self, compression: usize, width: usize) -> Option<()> {
        let group = compression.max(1);
        let opened = self.end.div_ceil(group) - self.start.div_ceil(group);
        self.charge::<Option<Address>>(1, opened)?;
        let active = if compression == 0 {
            opened
        } else {
            // Full visible selection and a partial writer can coexist.
            let live = selection::retained(group, ATTENTION_TOP).checked_add(1)?;
            opened.min(live)
        };
        self.charge::<f16>(active, group.checked_mul(width)?)
    }
    fn index(&mut self, group: usize, width: usize) -> Option<()> {
        if group == 0 { return Some(()); }
        let sealed = self.end / group - self.start / group;
        self.charge::<f32>(1, width)?;
        self.charge::<f32>(sealed, width)?;
        self.charge::<V>(1, sealed)
    }
    fn stage(&mut self, condition: bool, kind: bool, group: usize) -> Option<()> {
        successor_charges!(self, condition, kind, group);
        Some(())
    }
}
fn growth(live: usize, prior: usize, n: usize, limit: usize) -> Option<usize> {
    if n == 0 && limit == 1 { return Some(0); }
    let future = limit.checked_sub(1)?;
    let end = prior.checked_add(n)?.checked_add(usize::from(future > 0))?;
    if end < live { return None; }
    let mut plan = Growth { start: live, end, feedback: future.saturating_sub(1), bytes: 0 };
    plan.charge::<usize>(1, end - live)?;
    for &(i, condition, kind) in STAGES {
        plan.stage(condition, kind, COMPRESSION[i])?;
    }
    Some(plan.bytes)
}

// Stage missing backing under exclusive ownership. No view is attached to
// the causal state until the full set and the numerical cut are admitted.
// Reserving capacity preserves the absent (positive zero) initial state.
pub fn prepare<'a>(
    n: usize,
    limit: usize,
    live: usize,
    prior: usize,
    states: impl ExactSizeIterator<Item = &'a mut V>,
) -> Result<Grant, &'static str> {
    assert_eq!(states.len(), STAGES.len());
    let mut missing = Vec::new();
    let mut fixed = 0usize;
    if n != 0 || limit > 1 {
        for (&(_, _, kind), view) in STAGES.iter().zip(states) {
            let count = initial_extent(kind, INNER, D)?;
            if count <= view.capacity() {
                continue;
            }
            if !view.is_empty() {
                return Err("unbound state shape");
            }
            missing.try_reserve(1).map_err(|_| "capacity")?;
            let bytes = count.checked_mul(size_of::<f32>()).ok_or("capacity")?;
            let charge = platform::charge(bytes).ok_or("capacity")?;
            fixed = fixed.checked_add(charge).ok_or("capacity")?;
            missing.push((view, count, V::new()));
        }
    }
    let held = growth(live, prior, n, limit).ok_or("capacity")?;
    let mut grant = admit(n, limit, fixed, held)?;
    grant.held = held;
    for (_, count, staged) in &mut missing {
        staged.try_reserve_exact(*count).map_err(|_| "capacity")?;
    }
    for (view, _, staged) in missing {
        *view = staged;
    }
    Ok(grant)
}

#[inline(never)]
fn admit(n: usize, limit: usize, fixed: usize, held: usize) -> Result<Grant, &'static str> {
    let (physical, transfer) = resources()?;
    let available = physical.saturating_sub(fixed).saturating_sub(held);
    report!("SUCCESSORS live {} growth {}", n, held);
    report!("BACKING physical {} unresolved {}", physical, fixed);
    let rows = decode::observation_extent(lex::count());
    let scores = platform::charge(rows.checked_mul(size_of::<f32>()).ok_or("capacity")?)
        .ok_or("capacity")?;
    let result = cover(n, limit, available, transfer, scores);
    report!("GRANT suffix {} available {} transfer {} scores {} result {:?}", n, available, transfer, scores, result);
    result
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
