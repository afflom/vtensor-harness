pub fn check() {
    const LENGTH: usize = GROUPS * GROUP_SIZE;
    let low = vec![i8::MIN; LENGTH];
    let high = vec![i8::MAX; LENGTH];
    let mixed = (0..LENGTH).map(|i| i as i8).collect::<Vec<_>>();
    let xs: [&[i8; LENGTH]; 3] = [&low, &high, &mixed].map(|x| x.as_slice().try_into().unwrap());
    for uniform in [true, false] {
        let weight = |j: usize| {
            if uniform {
                i8::MIN
            } else {
                (j * 17 + j / GROUP_SIZE) as i8
            }
        };
        let gain = |g: usize| if uniform { GAIN } else { GAIN - (g % 2) as i32 };
        let read = |g: usize| -> Pair {
            core::array::from_fn(|v| {
                lane(core::array::from_fn(|j| weight(g * GROUP_SIZE + v * V + j)))
            })
        };
        let count = std::cell::Cell::new(0);
        let result: [WeightedProduct; 3] = weighted_product(
            |g| {
                assert_eq!(count.replace(g + 1), g);
                (read(g), gain(g))
            },
            xs,
        );
        assert_eq!(count.get(), GROUPS);
        let pair: [PairProduct; 3] = pair_product(|| read(0), xs.map(|x| x.first_chunk().unwrap()));
        for (k, x) in xs.iter().enumerate() {
            let term = |j: usize| i128::from(weight(j)) * i128::from(x[j]);
            let flat = (0..LENGTH)
                .rev()
                .map(|j| term(j) * i128::from(gain(j / GROUP_SIZE)))
                .sum::<i128>();
            assert_eq!(i128::from(result[k]), flat);
            assert_eq!((result[k] as f32).to_bits(), (flat as f32).to_bits());
            assert_eq!(i128::from(pair[k]), (0..GROUP_SIZE).map(term).sum::<i128>());
        }
    }
}
