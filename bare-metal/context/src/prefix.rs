#![allow(dead_code)]
extern crate alloc;
use core::sync::atomic::{AtomicUsize, Ordering};
use sha2::{Digest, Sha256};
type V = Vec<f32>;
macro_rules! report {($($x:tt)*)=>{{eprintln!($($x)*);}}}
#[path = "host_rows.rs"]
mod packed;
#[path = "host.rs"]
mod virt;
include!("common.rs");
fn main() {
    use lifecycle::{Event, State};
    let mut args = std::env::args().skip(1);
    let disk = args.next().unwrap();
    let size = args
        .next()
        .unwrap()
        .parse::<usize>()
        .unwrap()
        .checked_mul(1 << 20)
        .unwrap();
    virt::open(std::path::Path::new(&disk), size);
    let mut db = Store::new();
    let mut life = State::default();
    life.step(Event::Bind).unwrap();
    let seq = decode::Sequence::compile(&mut db, &mut life);
    let data = seq.serialize();
    life.step(Event::Unbind).unwrap();
    let root = blake3::hash(&data);
    eprintln!(
        "prefix bytes {} tokens {} blake3:{}",
        data.len(),
        seq.history.len(),
        root.to_hex()
    );
    std::fs::write(".local/prefix.bin", &data).unwrap();
    std::fs::write(
        ".local/prefix.rs",
        format!(
            "pub const SIZE:usize={};\npub const DIGEST:[u8;32]={:?};\n",
            data.len(),
            root.as_bytes()
        ),
    )
    .unwrap();
}
