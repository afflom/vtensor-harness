use std::{env, fs, path::PathBuf};
fn main() {
    let root = PathBuf::from(env::args().nth(1).unwrap());
    let bytes = fs::read(root.join("vectors")).unwrap();
    let mut data = bytes.chunks_exact(size_of::<f32>());
    let mut cases = 0;
    let mut words = 0;
    for line in fs::read_to_string(root.join("dimensions")).unwrap().lines() {
        let [width, d, n]: [usize; 3] = line
            .split_whitespace()
            .map(|v| v.parse().unwrap())
            .collect::<Vec<_>>()
            .try_into()
            .unwrap();
        let mut read = |count| {
            (0..count)
                .map(|_| f32::from_le_bytes(data.next().unwrap().try_into().unwrap()))
                .collect::<Vec<_>>()
        };
        let mut input = read(n);
        let weights = read(d);
        let expected = read(n);
        planes::apply_planes(&mut input, width, &weights).unwrap();
        for (x, y) in input.iter().zip(expected) {
            assert_eq!(x.to_bits(), y.to_bits());
        }
        cases += 1;
        words += n;
    }
    assert!(data.next().is_none() && data.remainder().is_empty() && words > 0);
    println!("{cases} indexed planes, {words} output words matched");
}
