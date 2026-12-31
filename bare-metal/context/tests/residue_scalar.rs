fn residue_pair(w: [i8; V], x: &[i8]) -> [i16; H] {
    core::array::from_fn(|j| {
        i16::from(w[j]) * i16::from(x[j]) + i16::from(w[H + j]) * i16::from(x[H + j])
    })
}
#[allow(dead_code)]
fn residue_join(a: [i16; H], b: [i16; H]) -> [i16; H] {
    core::array::from_fn(|j| a[j] + b[j])
}
fn residue_zero() -> [i32; H] {
    [0; H]
}
fn residue_mac(x: &mut [i32; H], v: [i16; H], m: i16) {
    for j in 0..H {
        x[j] += i32::from(v[j]) * i32::from(m);
    }
}
fn residue_finish(x: [i32; H]) -> [i32; H] {
    x
}
