mod resident {
    pub fn resolve_contract(x: [u8; 32]) -> [u8; 32] {
        x
    }
    pub fn contract() -> [u8; 32] {
        [0; 32]
    }
    pub fn producer() -> [u8; 32] {
        [1; 32]
    }
}
mod chat {
    pub struct Chat {
        pub sequence: super::Sequence,
        pub pending: Vec<usize>,
    }
    pub fn start() -> Vec<usize> {
        vec![]
    }
}
fn path() -> String {
    std::env::args().nth(1).unwrap()
}

fn fixture() -> (chat::Chat, Archive) {
    let mut states = Vec::new();
    let length = COMPRESSION.iter().copied().max().unwrap().max(1) * TILE + 1;
    for &(layer, _, recurrent) in STAGES {
        let mut s = State::default();
        s.memory = vec![-0., f32::MIN_POSITIVE, layer as f32];
        s.partial = vec![f32::MAX];
        s.ple = vec![vec![], vec![1., 2.]];
        s.history = vec![vec![-1.], vec![]];
        let group = COMPRESSION[layer].max(1);
        if !recurrent {
            for i in 0..length {
                s.kv.push(group, &[f16::from_bits(i as u16); KV], &[f16::NEG_ZERO; KV]);
            }
            if COMPRESSION[layer] > 0 {
                let full = length / group;
                for _ in 0..full / TILE {
                    s.pool
                        .tiles
                        .push(context::fresh(vec![layer as f32; TILE * ATTENTION_IDX]));
                }
                for _ in 0..full % TILE {
                    s.pool.tail.push(vec![0.; ATTENTION_IDX]);
                }
            }
        }
        states.push(s)
    }
    (
        chat::Chat {
            sequence: Sequence {
                states,
                history: vec![0; length],
                readout: None,
            },
            pending: vec![1],
        },
        Archive::new(),
    )
}

// Candidate only
fn candidate() {
    let expected = std::fs::read(path()).unwrap();
    let mut rejected = Demand::default();
    assert!(rejected.add(1, usize::MAX).is_none());
    assert!(rejected.add(usize::MAX, 1).is_none());
    let mut resumed = 0;
    for width in [SECTOR, PAGE] {
        let (mut chat, mut db) = fixture();
        let length = chat.sequence.history.len();
        virt::SENT.set(0);
        virt::WIDTH.set(width);
        virt::LIMIT.set(expected.len() - 1);
        assert_eq!(
            checkpoint(&mut chat, &mut db).unwrap_err(),
            "context volume full"
        );
        assert_eq!((virt::SENT.get(), db.cursor), (0, 0));
        virt::LIMIT.set(expected.len());
        virt::WIDTH.set(SECTOR - 1);
        assert!(checkpoint(&mut chat, &mut db).is_err());
        virt::WIDTH.set(width);
        chat.sequence.history.pop();
        assert!(checkpoint(&mut chat, &mut db).is_err());
        chat.sequence.history.push(0);
        assert_eq!((virt::SENT.get(), db.cursor), (0, 0));
        let mut plan = Publication::admit(&chat, &db).unwrap();
        assert_eq!(plan.buffer.len(), width);
        let root = plan.issue(&chat, &mut db);
        assert_eq!(virt::SENT.get(), expected.len());
        assert!(context::volume(&db) == expected);
        for state in &chat.sequence.states {
            assert!(state.kv.stored.iter().all(Option::is_none));
            assert!(state.pool.tiles.iter().all(|t| t.address.is_none()));
        }
        plan.attach(&mut chat);
        virt::LIMIT.set(usize::MAX);
        let mut second = Publication::admit(&chat, &db).unwrap();
        assert!(second.bytes < plan.bytes);
        let later = second.issue(&chat, &mut db);
        assert!(second.missing.is_empty());
        let end = db.cursor;
        let mut first = restart(&mut db, root, plan.head);
        assert_eq!(end, db.cursor);
        for &(layer, _, recurrent) in STAGES {
            let s = &mut chat.sequence.states[layer];
            let restored = &mut first.sequence.states[layer];
            assert_eq!(restored.memory[0].to_bits(), (-0f32).to_bits());
            assert_eq!(s.ple, restored.ple);
            if !recurrent {
                let g = COMPRESSION[layer].max(1);
                assert_eq!(s.kv.live.len(), length.div_ceil(g));
                if length % g != 0 {
                    assert_eq!(restored.kv.row(g, length - 1), s.kv.row(g, length - 1));
                    resumed += 1;
                }
                // The complete-read domain includes restored, nonresident
                // groups even when selection has no pruning work.
                let mut visited = 0;
                restored.kv.observe(&mut db, layer, g, true, |k, v| {
                    let (live_k, live_v) = s.kv.row(g, visited);
                    assert!(k
                        .iter()
                        .zip(live_k)
                        .all(|(a, b)| a.to_bits() == b.to_bits()));
                    assert!(v
                        .iter()
                        .zip(live_v)
                        .all(|(a, b)| a.to_bits() == b.to_bits()));
                    visited += 1;
                });
                assert_eq!(visited, length);
                s.kv.push(g, &[f16::ONE; KV], &[f16::ZERO; KV]);
                assert_eq!(s.kv.row(g, length).0[0], f16::ONE);
            }
        }
        assert_eq!(
            restart(&mut db, later, second.head).sequence.history,
            first.sequence.history
        );
        assert_eq!(db.cursor, end);
    }
    println!(
        "{{\"bytes\":{},\"digest\":\"{}\",\"widths\":[{},{}],\"resumed\":{}}}",
        expected.len(),
        blake3::hash(&expected),
        SECTOR,
        PAGE,
        resumed
    );
}
