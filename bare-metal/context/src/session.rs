// Persistent sessions are explicitly named by the launcher. The final record
// binds the full ordered input, pending continuation, and all per-layer roots.
// Layers are streamed one at a time, so we never serialize a full KV history
// into a second RAM buffer.
use context::{Address, Archive};
struct Record(Vec<u8>);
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
pub fn checkpoint(chat: &mut chat::Chat, db: &mut Archive) -> (Address, usize) {
    let seq = &mut chat.sequence;
    let mut head = Record(Vec::new());
    head.authority(&resident::contract(), &resident::producer());
    head.sequence(&seq.history, &chat.pending);
    for (layer, s) in seq.states.iter_mut().enumerate() {
        let group = COMPRESSION[layer].max(1);
        let mut r = Record(Vec::new());
        r.layer(&s.memory, &s.partial, &s.history, &s.ple, &s.pool.tail);
        r.count(&s.pool.tiles.len());
        for (id, tile) in s.pool.tiles.iter_mut().enumerate() {
            let a = tile.persist(db, layer, id);
            r.address(&a.offset, &a.digest);
        }
        r.count(&s.kv.count);
        let full = s.kv.count / group;
        let mut tail = Vec::new();
        for (i, rows) in core::mem::take(&mut s.kv.live) {
            if i < full {
                s.kv.seal(db, layer, i, group, rows)
            } else {
                tail = rows
            }
        }
        for a in &s.kv.stored[..full] {
            let a = a.unwrap();
            r.address(&a.offset, &a.digest);
        }
        for x in tail {
            r.lane(&x);
        }
        head.reference(&r.0.len(), &db.put("state", layer, 0, r.0));
    }
    let n = head.0.len();
    (db.put("checkpoint", 0, 0, head.0), n)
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
