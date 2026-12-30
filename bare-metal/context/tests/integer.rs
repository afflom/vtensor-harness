// Alien packet geometry, split integer accumulator, counted coefficient
// borrows and a flat i64 oracle independent of the planner's loop order.
const GROUP_SIZE: usize = 5;
const GROUPS: usize = 3;
const WIDTH: usize = GROUP_SIZE * GROUPS;
type Pair = [i8; GROUP_SIZE];
type Partial = [i32; 2];

fn partial_zero() -> Partial {
    [0; 2]
}
fn partial_dot(w: Pair, x: &Pair) -> Partial {
    let mut acc = partial_zero();
    for (i, a) in w.into_iter().enumerate() {
        acc[i % 2] += i32::from(a) * i32::from(x[i]);
    }
    acc
}
fn partial_scale(x: Partial, m: i32) -> Partial {
    x.map(|a| a * m)
}
fn partial_add(x: Partial, y: Partial) -> Partial {
    core::array::from_fn(|i| x[i] + y[i])
}
fn horizontal(x: Partial) -> i32 {
    x.into_iter().sum()
}

fn compare<const N: usize>(xs: [&[i8; WIDTH]; N]) {
    let weights: [Pair; GROUPS] = [
        [-128, 127, 0, -5, -1],
        [1, 2, 3, 4, 5],
        [127, 126, -128, -1, 127],
    ];
    let gains = [7, 0, 3];
    let count = std::cell::Cell::new(0);
    let actual = weighted_product(
        |g| {
            assert_eq!(count.replace(g + 1), g);
            (weights[g], gains[g])
        },
        xs,
    );
    assert_eq!(count.get(), GROUPS);
    let pair = pair_product(
        || {
            count.set(count.get() + 1);
            weights[0]
        },
        xs.map(|x| x.first_chunk().unwrap()),
    );
    assert_eq!(count.get(), GROUPS + 1);
    for (i, x) in xs.iter().enumerate() {
        let term = |j: usize| i64::from(x[j]) * i64::from(weights.as_flattened()[j]);
        let flat: i64 = (0..WIDTH)
            .rev()
            .map(|j| term(j) * i64::from(gains[j / GROUP_SIZE]))
            .sum();
        assert_eq!(i64::from(actual[i]), flat);
        assert_eq!(i64::from(pair[i]), (0..GROUP_SIZE).map(term).sum::<i64>());
    }
}

#[test]
fn shared_subtotals() {
    let x = [i8::MIN; WIDTH];
    let y = [i8::MAX; WIDTH];
    let z = core::array::from_fn(|i| i as i8 - 5);
    compare([&x]);
    compare([&z, &y]);
    compare([&x, &z, &y, &z, &x]);
}
