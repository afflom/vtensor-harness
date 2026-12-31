// Compile against the actual decoder's storage module and linked model geometry.
#![allow(dead_code)]
#[path = "../.local/system/platform.rs"]
mod platform;
extern crate alloc;
mod table { include!("../.local/system/values.rs"); }
use half::f16;
type V = Vec<f32>;
#[derive(Clone, Copy)]
struct Weight {
    disk: usize,
    off: usize,
    len: usize,
    fmt: u32,
    n: usize,
    rows: usize,
    count: usize,
    pitch: usize,
    stride: usize,
    program: Option<Program>,
    scalar: Option<table::Table>,
}
include!("../.local/system/catalog.rs");
macro_rules! report {($($x:tt)*)=>{{}}}
#[path = "../src/lex.rs"]
mod lex;
mod decode { include!(env!("PRISM_EXTENT")); }
#[path = "../src/context.rs"]
mod context;
#[path = "../src/host_rows.rs"]
mod packed;
#[path = "../src/selection.rs"]
mod selection;
mod virt {
    pub struct Drive(Vec<u8>);
    thread_local! {
        pub static LIMIT: std::cell::Cell<usize> = const {std::cell::Cell::new(usize::MAX)};
        pub static WIDTH: std::cell::Cell<usize> = const {std::cell::Cell::new(super::PAGE)};
        pub static SENT: std::cell::Cell<usize> = const {std::cell::Cell::new(0)};
    }
    thread_local! { pub static FREE: std::cell::Cell<usize> = const {std::cell::Cell::new(0)}; }
    pub fn page_capacity(_: usize) -> usize {
        FREE.get()
    }
    impl Drive {
        pub fn bytes(&self) -> &[u8] { &self.0 }
        pub fn new(n: usize) -> Self {
            assert_eq!(n, 1);
            Self(Vec::new())
        }
        pub fn max_read(&self) -> usize { WIDTH.get() }
        pub fn capacity(&self) -> usize {
            LIMIT.get()
        }
        pub fn write(&mut self, o: usize, b: &mut [u8]) {
            assert_eq!(self.0.len(), o);
            assert!(b.len() <= WIDTH.get() && b.len() % super::context::SECTOR == 0);
            assert!(o+b.len() <= self.capacity());
            SENT.set(SENT.get()+b.len());
            self.0.extend_from_slice(b)
        }
        pub fn read(&mut self, o: usize, b: &mut [u8]) {
            b.copy_from_slice(&self.0[o..o + b.len()])
        }
    }
}
use context::*;
#[allow(unused_parens)]
#[path = "../.local/system/arithmetic.rs"]
mod law;
#[allow(unused_parens)]
#[path = "../src/math.rs"]
mod math;
include!("../.local/system/maps.rs");
pub use mapped::*;
include!("../.local/system/stream.rs");
mod observed;
mod correlation;
fn f(i: usize) -> f16 {
    f16::from_bits((i % 0x7c00) as u16)
}
fn check_index(layer: usize, selected: usize) {
    let mut disk = Archive::new();
    let mut index = Index::default();
    virt::FREE.set(usize::MAX / PAGE);
    let n = selected + TILE + 1;
    let key = |i: usize| {
        (0..ATTENTION_IDX)
            .map(|j| {
                if j == 0 {
                    -0.0
                } else {
                    (i * ATTENTION_IDX + j) as f32
                }
            })
            .collect::<V>()
    };
    for id in 0..n {
        index.push(&mut disk, layer, selected, key(id));
    }
    let scan = |p: &mut Index, d: &mut Archive| {
        let mut seen = 0;
        p.project(d, layer, <[f32]>::to_vec).for_each(|row| {
            assert_eq!(row.len(), ATTENTION_IDX);
            assert!(row
                .iter()
                .zip(key(seen))
                .all(|(a, b)| a.to_bits() == b.to_bits()));
            seen += 1;
        });
        assert_eq!(seen, n);
    };
    scan(&mut index, &mut disk);
    scan(&mut index, &mut disk);
    let tiles = index.tiles.len();
    assert!(tiles > 0);
    assert_eq!(disk.stats.index_resident, tiles * 2);
    assert_eq!((disk.stats.reads, disk.stats.writes), (0, 0));
    let mut restored = Index {
        tail: index.tail.clone(),
        ..Default::default()
    };
    for (id, tile) in index.tiles.iter_mut().enumerate() {
        let a = tile.persist(&mut disk, layer, id);
        restored.tiles.push(Tile::archived(a));
    }
    assert_eq!(disk.stats.writes, tiles);
    scan(&mut restored, &mut disk);
    scan(&mut restored, &mut disk);
    assert_eq!(disk.stats.reads, tiles);
    for (id, tile) in restored.tiles.iter_mut().enumerate() {
        tile.persist(&mut disk, layer, id);
    }
    assert_eq!(disk.stats.writes, tiles);
    assert_eq!(disk.stats.index_fetches, tiles);
    assert_eq!(disk.stats.index_resident, 3 * tiles);
    println!("resident index {tiles} tiles, two scans with zero I/O, checkpoint writes {}, two restored scans with {} reads",disk.stats.writes,disk.stats.reads);
    virt::FREE.set(0);
}
fn main() {
    correlation::check();
    let mut disk = Archive::new();
    let layer = STAGES.iter().find(|s| !s.2).unwrap().0;
    let group = COMPRESSION[layer];
    let selected = ATTENTION_TOP / group;
    check_index(layer, selected);
    check_observation(layer, group);
    check_deferred(layer, group, selected, true);
    check_deferred(layer, group, selected, false);
    full_horizon(layer, group, selected);
    let mut history = History::default();
    let mut pool = Index::default();
    let total = selected + TILE + 1;
    for id in 0..total {
        for i in 0..group {
            let pos = id * group + i;
            history.push(group, &[f(pos); KV], &[-f(pos); KV]);
        }
        pool.push(&mut disk, layer, selected, vec![id as f32; ATTENTION_IDX]);
        let chosen: Vec<_> = ((id + 1).saturating_sub(selected)..=id).collect();
        history.select(&mut disk, layer, group, &chosen);
        assert!(history.live.len() <= selected);
        if id + 1 <= selected {
            assert_eq!(disk.cursor, 0)
        }
    }
    let mut scores = Vec::new();
    scores.extend(pool.project(&mut disk, layer, |v| v[0] as usize));
    assert_eq!(scores, (0..total).collect::<Vec<_>>());
    assert_eq!(disk.stats.index_fetches, pool.tiles.len());
    let first: Vec<_> = (0..selected).collect();
    let recent: Vec<_> = (total - selected..total).collect();
    history.push(group, &[f(0); KV], &[f(1); KV]);
    history.select(&mut disk, layer, group, &first);
    for pos in 0..selected * group {
        let (k, v) = history.row(group, pos);
        assert_eq!(k, [f(pos); KV]);
        assert_eq!(v, [-f(pos); KV])
    }
    assert_eq!(history.row(group, total * group).1, [f(1); KV]);
    let written = disk.stats.writes;
    history.select(&mut disk, layer, group, &recent);
    history.select(&mut disk, layer, group, &first);
    assert_eq!(written, disk.stats.writes);
    assert_eq!(history.live.len(), selected + 1);
    println!("history {} positions, {} active complete groups, one pending tail, {} index tiles, {} writes, {} reads",history.count,selected,pool.tiles.len(),disk.stats.writes,disk.stats.reads);
    if std::env::args().nth(1).is_some() {
        let a = history.stored[0].unwrap();
        disk.get("kv", layer, 1, a, group * ROW * size_of::<f16>());
        panic!("wrong address accepted");
    }
}

// Advance unobserved groups past the sparse boundary, then compare the
// actual provider's first two reads with independent exhaustive rankings.
fn check_deferred(layer: usize, group: usize, keep: usize, resident: bool) {
    let mut disk = Archive::new();
    virt::FREE.set(if resident { usize::MAX / PAGE } else { 0 });
    let mut history = History::default();
    let mut pool = Index::default();
    let complete = keep + TILE + 1;
    let positions = complete * group + group - 1;
    for pos in 0..positions {
        let x = f(pos).to_f32();
        let before = observed::heap();
        history.append(group, encode(&[x; KV]), encode(&[-x; KV]));
        if pos % group != 0 {
            assert_eq!(observed::heap(), before, "extra allocation within history extent");
        }
        if history.count % group == 0 {
            let id = pos / group;
            let mut key = vec![0.; ATTENTION_IDX];
            key[0] = (id % 17) as f32;
            key[1] = (id % 19) as f32;
            pool.push(&mut disk, layer, keep, key);
        }
        pool.resolve(&mut disk, layer, &mut history, None, 1.);
        assert!(history.live.len() <= keep + usize::from(history.count % group != 0));
    }
    assert_eq!(disk.stats.reads, 0);
    assert_eq!(disk.stats.index_fetches, 0);
    assert_eq!(disk.stats.index_resident, 0);
    let mut query = vec![0.; 2 * ATTENTION_IDX];
    for (a, b) in [(1., 2.), (0., 0.), (-1., 3.)] {
        query[0] = a;
        query[ATTENTION_IDX + 1] = b;
        pool.resolve(&mut disk, layer, &mut history, Some(&query), 1.);
        let score = |i: usize| (a * (i % 17) as f32).max(0.) + (b * (i % 19) as f32).max(0.);
        let mut ids = (0..complete).collect::<Vec<_>>();
        ids.sort_unstable_by(|&i, &j| score(j).partial_cmp(&score(i)).unwrap().then(i.cmp(&j)));
        ids.truncate(keep);
        ids.sort_unstable();
        let expected = ids
            .iter()
            .flat_map(|&id| id * group..(id + 1) * group)
            .chain(complete * group..positions);
        observed::replay(&mut disk, layer, group, &mut history, expected.clone());
        let mut rows = history.rows();
        for pos in expected {
            let (key, value) = rows.next().unwrap();
            assert!(key.iter().all(|x| x.to_bits() == f(pos).to_bits()));
            assert!(value.iter().all(|x| x.to_bits() == (-f(pos)).to_bits()));
        }
        assert!(rows.next().is_none());
    }
    println!("Deferred {} positions, zero history reads before observation, matched three full rankings, all FP16 words and ordered observations, resident index {}",positions,resident);
}

fn full_horizon(layer: usize, group: usize, keep: usize) {
    let n = CONTEXT / group;
    let ids = selection::causal((0..n).map(|i| i as f32), n, keep);
    assert_eq!(ids, (n - keep..n).collect::<Vec<_>>());
    assert_eq!(COMPRESSION[layer], group);
    println!(
        "Selection-only test, {} positions, {} scored groups, {} retained candidates",
        CONTEXT, n, keep
    );
}

fn check_observation(layer: usize, group: usize) {
    let mut disk = Archive::new();
    let mut history = History::default();
    for pos in 0..group * 3 + 1 {
        history.push(group, &[f(pos); KV], &[-f(pos); KV]);
    }
    history.select(&mut disk, layer, group, &[]);
    let writes = disk.stats.writes;
    assert_eq!(disk.stats.reads, 0);
    let scan = |h: &mut History, d: &mut Archive, complete| {
        let mut observed = Vec::new();
        h.observe(d, layer, group, complete, |k, v| {
            observed.push((k[0].to_bits(), v[0].to_bits()))
        });
        let expected: Vec<_> = (0..h.count)
            .filter(|i| complete || i / group == 1 || i / group == 3)
            .map(|i| (f(i).to_bits(), (-f(i)).to_bits()))
            .collect();
        assert_eq!(observed, expected);
    };
    virt::FREE.set(0);
    scan(&mut history, &mut disk, true);
    assert_eq!((disk.stats.reads, history.live.len()), (3, 1));
    history.select(&mut disk, layer, group, &[1]);
    scan(&mut history, &mut disk, false);
    assert_eq!(disk.stats.reads, 4);
    virt::FREE.set(usize::MAX / PAGE);
    scan(&mut history, &mut disk, true);
    scan(&mut history, &mut disk, true);
    assert_eq!((disk.stats.reads, disk.stats.writes), (6, writes));
    virt::FREE.set(0);
}
