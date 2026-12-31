// Compiled in the same module as the unmodified provider. The reference
// uses the predecessor's full-domain definition, never the new selector.
fn main() {
    let mut points = vec![0, usize::MAX];
    for &(lo, hi, _) in ROM_INTERVALS {
        points.extend([lo, hi]);
    }
    for i in 0..DIRECTORY.len() {
        points.push(i << SHIFT);
    }
    points.sort_unstable();
    points.dedup();
    for point in points {
        for at in [point.saturating_sub(1), point] {
            let expected = ROM_INTERVALS.partition_point(|&(_, stop, _)| stop <= at);
            assert_eq!(ordinal(at), expected, "wrong owner at {at}");
        }
    }
    use std::io::Write;
    let mut output = std::io::stdout().lock();
    output.write_all(&SHIFT.to_le_bytes()).unwrap();
    for &index in DIRECTORY.iter() {
        output.write_all(&index.to_le_bytes()).unwrap();
    }
}
