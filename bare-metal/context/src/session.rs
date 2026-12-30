// Persistent sessions are explicitly named by the launcher. The final record
// binds the full ordered input, pending continuation, and all per-layer roots.
// Layers are streamed one at a time, so we never serialize a full KV history
// into a second RAM buffer.
use context::{Address, Archive};
struct Record(Vec<u8>);
impl Record {
    fn number(&mut self, n: usize) {
        self.0.extend(n.to_le_bytes())
    }
    fn address(&mut self, a: Address) {
        self.number(a.offset);
        self.0.extend(a.digest)
    }
    fn ids(&mut self, v: &[usize]) {
        self.number(v.len());
        for &x in v {
            self.number(x)
        }
    }
    fn vector(&mut self, v: &[f32]) {
        self.number(v.len());
        for x in v {
            assert!(x.is_finite());
            self.0.extend(x.to_le_bytes())
        }
    }
    fn rows(&mut self, vs: &[V]) {
        self.number(vs.len());
        for v in vs {
            self.vector(v)
        }
    }
}
struct Scan<'a>(&'a [u8]);
impl Scan<'_> {
    fn take(&mut self, n: usize) -> &[u8] {
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        a
    }
    fn number(&mut self) -> usize {
        usize::from_le_bytes(self.take(size_of::<usize>()).try_into().unwrap())
    }
    fn address(&mut self) -> Address {
        Address {
            offset: self.number(),
            digest: self.take(32).try_into().unwrap(),
        }
    }
    fn ids(&mut self) -> Vec<usize> {
        let n = self.number();
        assert!(n <= CONTEXT && n <= self.0.len() / size_of::<usize>());
        (0..n)
            .map(|_| {
                let id = self.number();
                assert!(id < lex::count());
                id
            })
            .collect()
    }
    fn vector(&mut self) -> V {
        let n = self.number();
        self.take(n.checked_mul(size_of::<f32>()).unwrap())
            .as_chunks::<4>()
            .0
            .iter()
            .map(|a| {
                let x = f32::from_le_bytes(*a);
                assert!(x.is_finite());
                x
            })
            .collect()
    }
    fn rows(&mut self) -> Vec<V> {
        let n = self.number();
        assert!(n <= self.0.len() / size_of::<usize>());
        (0..n).map(|_| self.vector()).collect()
    }
}
pub fn checkpoint(chat: &mut chat::Chat, db: &mut Archive) -> (Address, usize) {
    let seq = &mut chat.sequence;
    let mut head = Record(resident::contract().to_vec());
    head.ids(&seq.history);
    head.ids(&chat.pending);
    for (layer, s) in seq.states.iter_mut().enumerate() {
        let group = COMPRESSION[layer].max(1);
        let mut r = Record(Vec::new());
        r.vector(&s.memory);
        r.vector(&s.partial);
        for v in [&s.history, &s.ple, &s.pool.tail] {
            r.rows(v)
        }
        r.number(s.pool.tiles.len());
        for (id, tile) in s.pool.tiles.iter_mut().enumerate() {
            r.address(tile.persist(db, layer, id))
        }
        r.number(s.kv.count);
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
            r.address(a.unwrap())
        }
        for x in tail {
            r.0.extend(x.to_le_bytes())
        }
        head.number(r.0.len());
        head.address(db.put("state", layer, 0, r.0));
    }
    let n = head.0.len();
    (db.put("checkpoint", 0, 0, head.0), n)
}
pub fn restart(db: &mut Archive, root: Address, len: usize) -> chat::Chat {
    let data = db.open_head(root, len);
    let mut head = Scan(&data);
    assert_eq!(
        head.take(32),
        resident::contract(),
        "different model contract"
    );
    let history = head.ids();
    assert!(history.starts_with(&chat::start()));
    let pending = head.ids();
    let mut states = Vec::with_capacity(STAGES.len());
    for &(layer, _, recurrent) in STAGES {
        let length = head.number();
        let a = head.address();
        let data = db.get("state", layer, 0, a, length);
        let mut r = Scan(&data);
        let mut s = State {
            memory: r.vector(),
            partial: r.vector(),
            history: r.rows(),
            ple: r.rows(),
            ..State::default()
        };
        s.pool.tail = r.rows();
        let n = r.number();
        assert!(n <= history.len() / context::TILE);
        s.pool.tiles = (0..n)
            .map(|_| context::Tile::archived(r.address()))
            .collect();
        let count = r.number();
        assert_eq!(count, if recurrent { 0 } else { history.len() });
        let group = COMPRESSION[layer].max(1);
        let full = count / group;
        if COMPRESSION[layer] > 0 {
            assert_eq!(s.pool.len(), full)
        }
        s.kv.count = full * group;
        s.kv.stored = (0..full).map(|_| Some(r.address())).collect();
        for _ in 0..count % group {
            let row: Vec<_> = r
                .take(context::ROW * size_of::<f16>())
                .as_chunks::<2>()
                .0
                .iter()
                .map(|a| f16::from_le_bytes(*a))
                .collect();
            let (k, v) = row.split_at(context::KV);
            s.kv.push(group, k, v);
        }
        if COMPRESSION[layer] == 0 || full <= ATTENTION_TOP / group {
            let all: Vec<_> = (0..full).collect();
            s.kv.select(db, layer, group, &all);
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
