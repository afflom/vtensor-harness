//! Ordered scalar partition, exact-piece lookup and ranked adjacent merges.
use super::*;
macro_rules! table {
    ($id:ident,$file:literal) => {
        static $id: &[u8] = include_bytes!(concat!("../.local/", $file, ".bin"));
    };
}
table!(PAIR, "pairs");
table!(RANK, "rank");
table!(OUT, "output");
table!(OFFSET, "offsets");
table!(ONE, "single");
table!(ORDER, "order");
table!(BYTES, "pieces");
table!(STOP, "terminal");
fn at(t: &[u8], i: usize) -> usize {
    u32::from_le_bytes(t[i * 4..][..4].try_into().unwrap()) as usize
}
pub fn piece(id: usize) -> &'static [u8] {
    &BYTES[at(OFFSET, id)..at(OFFSET, id + 1)]
}
pub fn end(id: usize) -> bool {
    STOP[id] != 0
}
pub fn count() -> usize {
    STOP.len()
}
fn category(c: char) -> u8 {
    RANGES[RANGES.partition_point(|v| v.0 <= c as u32) - 1].1
}
fn nl(c: char) -> bool {
    c == '\n' || c == '\r'
}
fn boundary(s: &[char]) -> usize {
    let mut i = 1;
    if s[0] == '\'' {
        let contractions = language::CONTRACTIONS;
        let mut prefix = alloc::string::String::new();
        for (j, &c) in s.iter().enumerate().skip(1) {
            let cp = c as u32;
            prefix.push(
                LOWER
                    .binary_search_by_key(&cp, |v| v.0)
                    .map(|k| char::from_u32(LOWER[k].1).unwrap())
                    .unwrap_or(c),
            );
            if contractions.contains(&prefix.as_str()) {
                return j + 1;
            }
            if !contractions.iter().any(|v| v.starts_with(&prefix)) {
                break;
            }
        }
    }
    let kind = |j: usize| s.get(j).copied().map(category).unwrap_or(0);
    if kind(0) == b'N' {
        return i;
    }
    if !nl(s[0]) && (kind(0) == b'L' || kind(i) == b'L') {
        while kind(i) == b'L' {
            i += 1
        }
        return i;
    }
    if kind(0) == b'P' || s[0] == ' ' && kind(i) == b'P' {
        while kind(i) == b'P' {
            i += 1
        }
        while i < s.len() && nl(s[i]) {
            i += 1
        }
        return i;
    }
    let mut line = None;
    i = 0;
    while kind(i) == b'S' {
        if nl(s[i]) {
            line = Some(i + 1)
        }
        i += 1
    }
    assert!(i > 0);
    line.unwrap_or(if i < s.len() && i > 1 { i - 1 } else { i })
}
fn lookup(n: usize, compare: impl Fn(usize) -> core::cmp::Ordering) -> Option<usize> {
    let (mut l, mut r) = (0, n);
    while l < r {
        let m = (l + r) / 2;
        match compare(m) {
            core::cmp::Ordering::Less => l = m + 1,
            core::cmp::Ordering::Greater => r = m,
            _ => return Some(m),
        }
    }
    None
}
fn segment(x: &[u8], result: &mut Vec<usize>) {
    if let Some(i) = lookup(ORDER.len() / 4, |i| piece(at(ORDER, i)).cmp(x)) {
        result.push(at(ORDER, i));
        return;
    }
    use alloc::collections::BinaryHeap;
    use core::cmp::Reverse;
    let mut ids: Vec<_> = x.iter().map(|&i| at(ONE, i as usize)).collect();
    let mut next: Vec<_> = (1..=x.len()).collect();
    let mut prev: Vec<_> = (0..x.len()).map(|i| i.saturating_sub(1)).collect();
    let mut heap = BinaryHeap::new();
    let add = |ids: &[usize], next: &[usize], i: usize, heap: &mut BinaryHeap<_>| {
        let j = next[i];
        if j == x.len() {
            return;
        }
        let key = (ids[i] * count() + ids[j]) as u64;
        if let Some(k) = lookup(PAIR.len() / 8, |m| {
            u64::from_le_bytes(PAIR[m * 8..][..8].try_into().unwrap()).cmp(&key)
        }) {
            heap.push(Reverse((at(RANK, k), i, j, ids[i], ids[j], at(OUT, k))))
        }
    };
    for i in 0..x.len() {
        add(&ids, &next, i, &mut heap)
    }
    while let Some(Reverse((_, i, j, a, b, id))) = heap.pop() {
        if ids[i] != a || ids[j] != b || next[i] != j {
            continue;
        }
        ids[i] = id;
        ids[j] = usize::MAX;
        next[i] = next[j];
        if next[i] < x.len() {
            prev[next[i]] = i
        }
        if i > 0 {
            add(&ids, &next, prev[i], &mut heap)
        }
        add(&ids, &next, i, &mut heap)
    }
    result.extend(ids.into_iter().filter(|&i| i != usize::MAX))
}
pub fn encode(text: &str) -> Vec<usize> {
    let mut ids = Vec::new();
    extend(text, &mut ids);
    ids
}
pub fn extend(text: &str, ids: &mut Vec<usize>) {
    let chars: Vec<_> = text.chars().collect();
    let (mut start, mut byte) = (0, 0);
    while start < chars.len() {
        let n = boundary(&chars[start..]);
        let size: usize = chars[start..start + n].iter().map(|c| c.len_utf8()).sum();
        segment(&text.as_bytes()[byte..byte + size], ids);
        byte += size;
        start += n
    }
}
