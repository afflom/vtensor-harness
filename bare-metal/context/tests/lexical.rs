// Use the same generated scanner and physical lookup tables as the guest.
#![allow(dead_code)]
extern crate alloc;
mod table { include!("../.local/system/values.rs"); }
use std::io::Read;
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
#[path = "../src/lex.rs"]
mod lex;
fn size(input: &mut impl Read) -> usize {
    let mut b = [0; size_of::<u64>()];
    input.read_exact(&mut b).unwrap();
    u64::from_le_bytes(b).try_into().unwrap()
}
fn main() {
    let mut input = std::io::BufReader::new(std::io::stdin().lock());
    let mut cases = 0;
    let mut total = 0;
    loop {
        let n = size(&mut input);
        if n == 0 {
            break;
        }
        let mut bytes = vec![0; n - 1];
        input.read_exact(&mut bytes).unwrap();
        let text = std::str::from_utf8(&bytes).unwrap();
        let ids = lex::encode(text);
        let count = size(&mut input);
        assert_eq!(ids.len(), count, "case {cases}");
        for (i, id) in ids.into_iter().enumerate() {
            let mut b = [0; size_of::<u32>()];
            input.read_exact(&mut b).unwrap();
            assert_eq!(
                id,
                u32::from_le_bytes(b) as usize,
                "case {cases}, token {i}"
            );
        }
        total += count;
        cases += 1;
    }
    assert_eq!(cases, size(&mut input));
    assert!(cases > 0 && total > 0);
    assert_eq!(input.read(&mut [0]).unwrap(), 0);
    println!("Verified {cases} dynamic inputs and {total} token identities");
}
