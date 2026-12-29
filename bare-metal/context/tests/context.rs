// Compile against the actual decoder's storage module and linked model geometry.
#![allow(dead_code)]
extern crate alloc;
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
}
include!("../.local/system/catalog.rs");
#[path = "../src/context.rs"]
mod context;
mod virt {
    pub struct Drive(Vec<u8>);
    pub fn page_capacity(_: usize) -> usize {
        unreachable!()
    }
    impl Drive {
        pub fn new(n: usize) -> Self {
            assert_eq!(n, 1);
            Self(Vec::new())
        }
        pub fn capacity(&self) -> usize {
            usize::MAX
        }
        pub fn write(&mut self, o: usize, b: &mut [u8]) {
            assert_eq!(self.0.len(), o);
            self.0.extend_from_slice(b)
        }
        pub fn read(&mut self, o: usize, b: &mut [u8]) {
            b.copy_from_slice(&self.0[o..o + b.len()])
        }
    }
}
use context::*;
fn f(i: usize) -> f16 {
    f16::from_bits((i % 0x7c00) as u16)
}
fn main() {
    let mut disk = Archive::new();
    let layer = STAGES.iter().find(|s| !s.2).unwrap().0;
    let group = COMPRESSION[layer];
    let selected = ATTENTION_TOP / group;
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
    pool.visit(&mut disk, layer, |v| scores.push(v[0] as usize));
    assert_eq!(scores, (0..total).collect::<Vec<_>>());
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
