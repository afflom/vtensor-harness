// An executable is admitted with the Verdant spectrum law. Only the
// independent coefficients cross the boundary, irrespective of head count.
pub fn coefficients(dst: &mut [f32], base: f32, position: i32) -> Option<()> {
    let dims = u32::try_from(dst.len()).ok()?;
    if dims == 0 || dims % 2 != 0 || !base.is_finite() || base <= 0. || position < 0 {
        return None;
    }
    let spectrum = linear::RotarySpectrum::new(linear::RotaryParameters {
        dimensions: dims,
        context: 0,
        base,
        frequency_scale: 1.,
        extension: 0.,
        magnitude: 1.,
        rotations: [0.; 2],
        truncate: false,
    })
    .ok()?;
    let mut phase = linear::signed_word_f32(position).ok()?;
    let (cos, sin) = dst.split_at_mut(dst.len() / 2);
    for (i, (c, s)) in cos.iter_mut().zip(sin).enumerate() {
        (*c, *s) = spectrum.weights(phase, 1., i as u32, false).ok()?;
        phase = spectrum.advance(phase).ok()?;
    }
    Some(())
}
