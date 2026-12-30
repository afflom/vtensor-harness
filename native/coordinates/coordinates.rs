//! ABI adapters only. TensorIndex.elementOffset owns the address law.
//! A host span uses one coordinate for its origin and one for its displacement.
use super::BackendError;

#[inline]
pub(super) fn element([i, j, k, l]: [usize; 4], [a, b, c, d]: [usize; 4]) -> Option<usize> {
    let byte = vtensor_index::run(
        i as u64, j as u64, k as u64, l as u64, a as u64, b as u64, c as u64, d as u64,
    )
    .ok()?;
    byte.try_into().ok()
}

#[inline]
pub(super) fn advance(base: u64, index: u64, step: u64) -> Result<u64, BackendError> {
    vtensor_index::run(base, index, 0, 0, 1, step, 0, 0).map_err(BackendError::overflow)
}
