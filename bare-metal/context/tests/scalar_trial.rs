// Independent interpreter of the pinned Verdant programs (9e1d8aa).
// Kept outside both execution targets. No target code calls this module.
#[path = "scalar_oracle.rs"]
mod reference;
fn pair((a, b): (f32, f32)) -> [u32; 2] {
    [a.to_bits(), b.to_bits()]
}
pub fn check() {
    let mut samples = 0;
    for sign in [0, 1u32 << 31] {
        for exponent in 0..255 {
            for mantissa in [0, 1, 0x200000, 0x400000, 0x7ffffe, 0x7fffff] {
                let x = f32::from_bits(sign | (exponent << 23) | mantissa);
                assert_eq!(
                    crate::math::smooth(x).to_bits(),
                    reference::smooth(x).to_bits(),
                    "{x}"
                );
                samples += 1;
            }
        }
    }
    for i in -4096..=4096 {
        let x = i as f32 / 64.;
        assert_eq!(
            crate::math::smooth(x).to_bits(),
            reference::smooth(x).to_bits(),
            "{x}"
        );
        assert_eq!(
            pair(crate::math::observe(x)),
            pair(reference::rotation(x)),
            "{x}"
        );
        samples += 1;
    }
    fn scan<const N: usize>(base: f32, start: usize, end: usize) -> usize {
        let width = N * 2;
        let factor = crate::law::frequency(base.into(), width as f64);
        let domain = crate::math::Phase::<N>::domain(base, start..end);
        assert_eq!(domain.len(), end - start);
        for (position, phase) in (start..end).zip(domain) {
            let mut theta = position as f32;
            let stride = width + 3;
            let mut expected: Vec<_> = (0..stride * 3)
                .map(|i| match i % 5 {
                    0 => -0.,
                    1 => f32::MIN_POSITIVE,
                    _ => (i as f32 - 1.5) * 0.3,
                })
                .collect();
            let mut visited = expected.clone();
            let mut single = expected.clone();
            for j in 0..N {
                let (s, c) = reference::rotation(theta);
                theta = crate::law::product(theta, factor);
                for row in expected.chunks_exact_mut(stride) {
                    let (a, b) = (row[j], row[N + j]);
                    row[j] = crate::law::rotary_real(a, b, c, s);
                    row[N + j] = crate::law::rotary_imag(a, b, c, s);
                }
            }
            phase.apply(&mut visited, stride);
            crate::math::Phase::<N>::new(base, position).apply(&mut single, stride);
            for ((x, y), z) in visited.iter().zip(single).zip(expected) {
                assert_eq!(x.to_bits(), z.to_bits());
                assert_eq!(y.to_bits(), z.to_bits());
            }
        }
        end - start
    }
    let n = scan::<1>(2., 0, 19)
        + scan::<7>(1024., 17, 77)
        + scan::<32>(10000000., 262120, 262145)
        + scan::<9>(10000., 16777210, 16777225);
    println!("VERIFIED {samples} softplus inputs, 8193 circular pairs, {n} shared position scans");
}
