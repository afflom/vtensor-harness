// Alternate disjoint partition of the same signed dot instruction.
const V: usize = 8;
type Lane = [i8; V];
fn lane(values: Lane) -> Lane {
    values
}
type Stripes = [i32; 2];
fn partial_zero() -> Stripes {
    [0; 2]
}
fn accumulate(mut sum: Stripes, w: Lane, x: &[i8]) -> Stripes {
    for j in 0..V {
        sum[j % 2] += i32::from(w[j]) * i32::from(x[j]);
    }
    sum
}
fn partial_scale(x: Stripes, m: i32) -> Stripes {
    x.map(|a| a * m)
}
fn partial_add(x: Stripes, y: Stripes) -> Stripes {
    core::array::from_fn(|i| x[i] + y[i])
}
fn horizontal(x: Stripes) -> i32 {
    x.into_iter().sum()
}
fn main() {
    check_precision();
}
