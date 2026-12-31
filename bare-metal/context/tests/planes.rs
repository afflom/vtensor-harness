extern crate alloc;
fn verify<const N: usize>() {
    let width = 3 * N;
    let stride = width + 1;
    let base = 0.25;
    let first = 4;
    let end = 17;
    let domain = Phase::<N>::domain(base, first..end);
    assert_eq!(domain.len(), end - first);
    for (position, state) in (first..end).zip(domain) {
        let mut values: Vec<_> = (0..5 * stride).map(|i| i as f32 - 7.5).collect();
        let mut expected = values.clone();
        for row in expected.chunks_exact_mut(stride) {
            let mut scale = position as f32;
            row[..width].rotate_left(N);
            for v in &mut row[2 * N..width] {
                *v *= scale;
                scale *= base * width as f32;
            }
        }
        state.apply(&mut values, stride);
        assert!(values
            .into_iter()
            .zip(expected)
            .all(|(a, b)| a.to_bits() == b.to_bits()));
    }
}
fn main() {
    assert_eq!(PLANES, 3);
    verify::<1>();
    verify::<5>();
    verify::<13>();
}
