// Wire format of decoder/tools/lexicon-reference.cpp. Use the actual
// no_std scanner and linked views, with no vocabulary or Unicode filters.
#![allow(dead_code)]
extern crate alloc;
use std::io::{BufRead, Read, Write};
include!("lexical_image.rs");

fn word(out: &mut impl Write, value: usize) {
    out.write_all(&u32::try_from(value).unwrap().to_le_bytes())
        .unwrap();
}

fn main() {
    let mut args = std::env::args().skip(1);
    let mut out = std::io::BufWriter::new(std::io::stdout().lock());
    match args.next().as_deref() {
        Some("vocabulary") => {
            assert_eq!(lex::count().to_string(), args.next().unwrap());
            for id in 0..lex::count() {
                let bytes = lex::piece(id);
                word(&mut out, bytes.len());
                out.write_all(&[u8::from(lex::end(id))]).unwrap();
                out.write_all(bytes).unwrap();
            }
        }
        Some("encode") => {
            let mut input = std::io::stdin().lock();
            let mut text = Vec::new();
            let mut ids = Vec::new();
            let mut incremental = Vec::new();
            let (mut cases, mut bytes, mut tokens) = (0usize, 0usize, 0usize);
            while !input.fill_buf().unwrap().is_empty() {
                let mut n = [0; size_of::<u32>()];
                input.read_exact(&mut n).unwrap();
                text.resize(u32::from_le_bytes(n).try_into().unwrap(), 0);
                input.read_exact(&mut text).unwrap();
                ids.clear();
                let blank = lex::consume(&mut text.iter().copied(), &mut ids).unwrap();
                assert_eq!(blank, std::str::from_utf8(&text).unwrap().trim().is_empty());
                input.read_exact(&mut n).unwrap();
                let mut suffix = std::str::from_utf8(&text).unwrap();
                incremental.clear();
                for _ in 0..u32::from_le_bytes(n) {
                    input.read_exact(&mut n).unwrap();
                    let len = usize::try_from(u32::from_le_bytes(n)).unwrap();
                    assert!(len > 0);
                    let (segment, next) = suffix.split_at(len);
                    lex::consume(&mut segment.bytes(), &mut incremental).unwrap();
                    suffix = next;
                }
                assert!(suffix.is_empty());
                assert!(
                    ids == incremental,
                    "different incremental output for case {cases}"
                );
                word(&mut out, ids.len());
                let mut rest = text.as_slice();
                for &id in &ids {
                    let token = lex::piece(id);
                    assert!(!lex::end(id) && !token.is_empty());
                    rest = rest
                        .strip_prefix(token)
                        .expect("non-reversible tokenization");
                    word(&mut out, id);
                }
                assert!(rest.is_empty());
                cases += 1;
                bytes += text.len();
                tokens += ids.len();
            }
            for observed in [cases, bytes, tokens] {
                assert_eq!(observed.to_string(), args.next().unwrap());
            }
        }
        _ => panic!("missing observation"),
    }
    assert!(args.next().is_none());
    out.flush().unwrap();
}
