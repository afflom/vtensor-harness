// Persistent sessions are explicitly named by the launcher. The final record
// binds the full ordered input, pending continuation, and all per-layer roots.
// Layers are streamed one at a time, so we never serialize a full KV history
// into a second RAM buffer.
use context::{Address, Archive};
struct Record<'a>(context::Outbound<'a>);
struct Scan<'a>(&'a [u8]);
impl<'a> Scan<'a> {
    fn extent(&mut self) -> Address {
        let (offset, digest) = self.address();
        Address { offset, digest }
    }
    fn take(&mut self, n: usize) -> &'a [u8] {
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        a
    }
}
include!("../.local/system/checkpoint.rs");
// The layout owns descriptors, never a copy of the state payload. At a
// failed grant nothing has been issued, including archive addresses.
struct Publication {
    roots: Vec<(usize, Address)>,
    missing: Vec<Address>,
    bytes: usize,
    head: usize,
    buffer: Vec<u8>,
}
struct Sealed<'a>(core::slice::Iter<'a, Address>);
impl Sealed<'_> {
    fn get(&mut self, existing: Option<Address>) -> Address {
        existing.unwrap_or_else(|| *self.0.next().unwrap())
    }
}

fn directory(s: &State, group: usize) -> Option<(usize, &[f16])> {
    let full = s.kv.count / group;
    let rem = s.kv.count % group;
    if s.kv.stored.len() != s.kv.count.div_ceil(group) {
        return None;
    }
    let tail = if rem == 0 {
        &[][..]
    } else {
        s.kv.live.get(&full)?.as_slice()
    };
    if tail.len() != rem.checked_mul(context::ROW)? {
        return None;
    }
    Some((full, tail))
}

impl Publication {
    fn admit(chat: &chat::Chat, db: &Archive) -> Result<Self, &'static str> {
        let mut demand = context::Demand::default();
        let mut roots = Vec::new();
        let mut missing = Vec::new();
        let states = &chat.sequence.states;
        let length = chat.sequence.history.len();
        if states.len() != STAGES.len() || length > CONTEXT || chat.pending.len() > CONTEXT {
            return Err("state domain");
        }
        roots
            .try_reserve_exact(states.len())
            .map_err(|_| "capacity")?;
        let mut plan = || -> Option<(usize, usize)> {
            let mut entries = 0usize;
            for (layer, s) in states.iter().enumerate() {
                let group = COMPRESSION[layer].max(1);
                let (full, tail) = directory(s, group)?;
                let (index, _, recurrent) = STAGES[layer];
                if index != layer
                    || s.kv.count != if recurrent { 0 } else { length }
                    || (COMPRESSION[layer] > 0 && s.pool.len() != full)
                    || s.pool.tiles.len() > length / context::TILE
                {
                    return None;
                }
                for tile in &s.pool.tiles {
                    if tile.address.is_none() {
                        if tile.rows.len() != context::TILE * ATTENTION_IDX {
                            return None;
                        }
                        demand.add(1, core::mem::size_of_val(tile.rows.as_slice()))?;
                        entries = entries.checked_add(1)?;
                    }
                }
                for (id, slot) in s.kv.stored[..full].iter().enumerate() {
                    if slot.is_none() {
                        let rows = s.kv.live.get(&id)?;
                        if rows.len() != group.checked_mul(context::ROW)? {
                            return None;
                        }
                        demand.add(1, core::mem::size_of_val(rows.as_slice()))?;
                        entries = entries.checked_add(1)?;
                    }
                }
                let n = layer_extent(s, full, tail.len())?;
                demand.add(1, n)?;
                roots.push((n, Address::default()));
            }
            let head = root_extent(chat)?;
            demand.add(1, head)?;
            Some((entries, head))
        };
        let (entries, head) = plan().ok_or("checkpoint extent")?;
        missing.try_reserve_exact(entries).map_err(|_| "capacity")?;
        let buffer = db.reserve(&demand)?;
        Ok(Self {
            roots,
            missing,
            head,
            buffer,
            bytes: demand.bytes,
        })
    }

    // Nothing in the live graph is modified while device requests are
    // outstanding. Each child receives its coordinate upon completion.
    fn issue(&mut self, chat: &chat::Chat, db: &mut Archive) -> Address {
        let first = db.cursor;
        let buffer = &mut self.buffer;
        for (layer, (s, (length, addr))) in
            chat.sequence.states.iter().zip(&mut self.roots).enumerate()
        {
            let (full, tail) = directory(s, COMPRESSION[layer].max(1)).unwrap();
            let start = self.missing.len();
            for (id, tile) in s.pool.tiles.iter().enumerate() {
                if tile.address.is_none() {
                    self.missing.push(db.write(
                        buffer,
                        "index",
                        layer,
                        id,
                        tile.rows.iter().map(|x| x.to_le_bytes()),
                    ));
                }
            }
            for (id, stored) in s.kv.stored[..full].iter().enumerate() {
                if stored.is_none() {
                    self.missing.push(db.write(
                        buffer,
                        "kv",
                        layer,
                        id,
                        s.kv.live[&id].iter().map(|x| x.to_le_bytes()),
                    ));
                }
            }
            let mut sealed = Sealed(self.missing[start..].iter());
            let mut out = Record(db.begin(buffer, "state", layer, 0, *length));
            layer_payload(&mut out, s, full, tail, &mut sealed);
            assert!(sealed.0.next().is_none());
            *addr = out.0.finish();
        }
        let mut out = Record(db.begin(buffer, "checkpoint", 0, 0, self.head));
        root_payload(&mut out, chat, &self.roots);
        let root = out.0.finish();
        assert_eq!(db.cursor - first, self.bytes);
        root
    }

    // Attach immutable backing only after the root is complete. Never
    // evict the live owner as a side effect of observing its contents.
    fn attach(&self, chat: &mut chat::Chat) {
        let mut sealed = Sealed(self.missing.iter());
        for (layer, s) in chat.sequence.states.iter_mut().enumerate() {
            let full = s.kv.count / COMPRESSION[layer].max(1);
            for tile in &mut s.pool.tiles {
                tile.address = Some(sealed.get(tile.address));
            }
            for slot in &mut s.kv.stored[..full] {
                *slot = Some(sealed.get(*slot));
            }
        }
        assert!(sealed.0.next().is_none());
    }
}

pub fn checkpoint(
    chat: &mut chat::Chat,
    db: &mut Archive,
) -> Result<(Address, usize), &'static str> {
    let mut plan = Publication::admit(chat, db)?;
    let root = plan.issue(chat, db);
    plan.attach(chat);
    report!(
        "PUBLICATION root {} padded {} transfer {} descriptors {} resolved {}",
        plan.head,
        plan.bytes,
        plan.buffer.len(),
        plan.roots.capacity() * size_of::<(usize, Address)>()
            + plan.missing.capacity() * size_of::<Address>(),
        plan.missing.len()
    );
    Ok((root, plan.head))
}
pub fn restart(db: &mut Archive, root: Address, len: usize) -> chat::Chat {
    let data = db.open_head(root, len);
    let mut head = Scan(&data);
    let (contract, producer) = head.authority();
    assert_eq!(contract, resident::contract(), "different model contract");
    report!("PRODUCER {}", blake3::Hash::from_bytes(producer).to_hex());
    let (history, pending) = head.sequence();
    assert!(history.starts_with(&chat::start()));
    let mut states = Vec::with_capacity(STAGES.len());
    for &(layer, _, recurrent) in STAGES {
        let (length, a) = head.reference();
        let data = db.get("state", layer, 0, a, length);
        let mut r = Scan(&data);
        let (memory, partial, kernel, ple, tail) = r.layer();
        let mut s = State {
            memory,
            partial,
            history: kernel,
            ple,
            ..State::default()
        };
        s.pool.tail = tail;
        let (n,) = r.count();
        assert!(n <= history.len() / context::TILE);
        s.pool.tiles = (0..n)
            .map(|_| context::Tile::archived(r.extent()))
            .collect();
        let (count,) = r.count();
        assert_eq!(count, if recurrent { 0 } else { history.len() });
        let group = COMPRESSION[layer].max(1);
        let full = count / group;
        if COMPRESSION[layer] > 0 {
            assert_eq!(s.pool.len(), full)
        }
        s.kv.count = full * group;
        s.kv.stored = (0..full).map(|_| Some(r.extent())).collect();
        for _ in 0..count % group {
            let row: Vec<_> = (0..context::ROW).map(|_| r.lane().0).collect();
            let (k, v) = row.split_at(context::KV);
            s.kv.push(group, k, v);
        }
        assert!(r.0.is_empty());
        states.push(s);
    }
    assert!(head.0.is_empty());
    chat::Chat {
        sequence: Sequence {
            history,
            states,
            readout: None,
        },
        pending,
    }
}
