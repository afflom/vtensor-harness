// Independent flat oracle. The tested consumer is the production projection.
#![allow(dead_code)]
extern crate alloc;
use std::collections::BTreeMap;
include!("lexical_image.rs");

fn indices(bytes: &[u8]) -> impl Iterator<Item = usize> + '_ {
    bytes
        .chunks_exact(size_of::<u32>())
        .map(|b| u32::from_le_bytes(b.try_into().unwrap()) as usize)
}

#[test]
fn ordered_reductions() {
    let vocabulary = lex::count();
    let keys = include_bytes!("../.local/pairs.bin").chunks_exact(size_of::<u64>());
    let ranks = indices(include_bytes!("../.local/rank.bin"));
    let outputs = indices(include_bytes!("../.local/output.bin"));
    let mut edges = BTreeMap::new();
    let mut producers = BTreeMap::<usize, Vec<_>>::new();
    for ((word, rank), id) in keys.zip(ranks).zip(outputs) {
        let key = usize::try_from(u64::from_le_bytes(word.try_into().unwrap())).unwrap();
        let (a, b) = (key / vocabulary, key % vocabulary);
        assert!(a < vocabulary && id < vocabulary);
        assert_eq!(lex::piece(id), [lex::piece(a), lex::piece(b)].concat());
        assert_eq!(edges.insert((a, b), (rank, id)), None);
        producers.entry(id).or_default().push((rank, a, b));
    }
    assert_eq!(
        edges.len() * size_of::<u64>(),
        include_bytes!("../.local/pairs.bin").len()
    );
    assert_eq!(
        edges.len() * size_of::<u32>(),
        include_bytes!("../.local/rank.bin").len()
    );
    assert_eq!(
        edges.len() * size_of::<u32>(),
        include_bytes!("../.local/output.bin").len()
    );
    let mut cells = Vec::new();
    let mut actual = Vec::new();
    let mut cases = 0;
    let mut check = |input: &[usize]| {
        let mut expected = input.to_vec();
        while let Some((_, i, id)) = expected
            .windows(2)
            .enumerate()
            .filter_map(|(i, p)| edges.get(&(p[0], p[1])).map(|&(r, id)| (r, i, id)))
            .min()
        {
            expected[i] = id;
            expected.remove(i + 1);
        }
        actual.clear();
        lex::reduce(&mut cells, input.iter().copied(), &mut actual).unwrap();
        assert_eq!(actual, expected, "input {input:?}");
        cases += 1;
    };
    let mut inversions = 0;
    let mut tied = 0;
    for (&(a, b), &(rank, _)) in &edges {
        check(&[a, b]);
        if a == b {
            check(&[a, a, a]);
            check(&[a, a, a, a, a]);
            tied += 1;
        }
        for (value, side) in [(a, true), (b, false)] {
            for &(prior, l, r) in producers.get(&value).into_iter().flatten() {
                let chain = if side { [l, r, b] } else { [a, l, r] };
                check(&chain);
                if prior >= rank {
                    inversions += 1;
                    check(&[b, l, r, b, a]);
                    check(&[a, b, a, l, r, b, a]);
                }
            }
        }
    }
    eprintln!(
        "{} flat comparisons, {} inversions, {} self-pairs",
        cases, inversions, tied
    );
}

#[test]
fn unicode_and_late_failure() {
    let mut ids = Vec::new();
    for point in (0..=char::MAX as u32).filter_map(char::from_u32) {
        let mut buf = [0; char::MAX.len_utf8()];
        let text = point.encode_utf8(&mut buf);
        ids.clear();
        assert_eq!(
            lex::consume(&mut text.bytes(), &mut ids).unwrap(),
            text.trim().is_empty()
        );
        assert!(ids
            .iter()
            .flat_map(|&id| lex::piece(id).iter().copied())
            .eq(text.bytes()));
    }
    for text in [
        "\u{feff}é\u{2003}😀",
        "   abc",
        "   ",
        " \r\n",
        "I've",
        "a\0b",
        "1.20e-1",
    ] {
        let mut expected = Vec::new();
        let blank = lex::consume(&mut text.bytes(), &mut expected).unwrap();
        let bytes = text.as_bytes();
        for cut in 0..=bytes.len() {
            let mut source = bytes[..cut].iter().chain(&bytes[cut..]).copied();
            ids.clear();
            assert_eq!(lex::consume(&mut source, &mut ids), Ok(blank));
            assert_eq!(ids, expected);
        }
    }
    for bytes in [
        b"\xff".as_slice(),
        b"\xc0\x80",
        b"\xe2\x82",
        b"\xed\xa0\x80",
        b"\x80",
        b"\xf4\x90\x80\x80",
        b"\xf0\x90\x80",
    ] {
        for cut in 0..=bytes.len() {
            let mut input = b"123 valid "
                .iter()
                .chain(&bytes[..cut])
                .chain(&bytes[cut..])
                .copied();
            let mut private = Vec::new();
            assert_eq!(lex::consume(&mut input, &mut private), Err("utf8"));
            ids.clear();
            assert_eq!(
                lex::consume(&mut b"ab".iter().copied(), &mut ids),
                Ok(false)
            );
            assert!(ids
                .iter()
                .flat_map(|&id| lex::piece(id).iter().copied())
                .eq(b"ab".iter().copied()));
        }
    }
}
