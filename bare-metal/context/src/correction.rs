//! Rebuild the successor of a confirmed delta on its exact predecessor.
//! The caller owns the prefix, layer and head binding. No query or score
//! is needed here. Preserve each rounding boundary of the SDK transition.
pub(crate) fn apply(
    state: &mut [f32],
    key: &[f32],
    decay: &[f32],
    corrections: &[f32],
) -> Option<()> {
    let width = key.len();
    if width == 0
        || state.len() != width.checked_mul(width)?
        || corrections.len() != width
        || !(decay.len() == 1 || decay.len() == width)
        || !decay.iter().all(|&v| v.is_finite() && v >= 0.)
        || !key.iter().chain(corrections).all(|v| v.is_finite())
    {
        return None;
    }
    if let [factor] = decay {
        return crate::ops::broadcast(state, key, *factor, corrections);
    }
    crate::ops::diagonal(state, key, decay, corrections)
}
