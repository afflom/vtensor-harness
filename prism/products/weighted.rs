// Verdant weighted_blend::f0 selects which term is scaled at the pivot.
// This choice, and the binary32 factor, are shared by the whole value row.
// Preserve both rounding points (no mul_add) and the generated NaN word.
#[inline]
fn canonical(value: f32) -> f32 {
    if value.is_nan() {
        f32::NAN
    } else {
        value
    }
}

pub fn blend(sums: &mut [f32], row: &[f32], raised: bool, weight: f32) {
    assert_eq!(sums.len(), row.len());
    if raised {
        for (prior, &sample) in sums.iter_mut().zip(row) {
            *prior = canonical((*prior * weight) + sample);
        }
    } else {
        for (prior, &sample) in sums.iter_mut().zip(row) {
            *prior = canonical(*prior + (sample * weight));
        }
    }
}

pub fn scale(sums: &mut [f32], weight: f32) {
    for prior in sums {
        *prior = canonical(*prior * weight);
    }
}
