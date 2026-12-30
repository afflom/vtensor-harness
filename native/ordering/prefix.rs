// The score and index are both exact 32-bit words. No row-sized key,
// permutation or scratch array is needed for a proper prefix.
use super::{RowRankingF32, TensorComputeError};
use verdant_row_ranking::{run, Adt0 as Request};

#[inline]
fn score(descending: bool, value: f32) -> Result<u32, TensorComputeError> {
    let key = run(Request::C1(descending, value.to_bits().into()))
        .map_err(|_| RowRankingF32::invalid())?
        .ok_or_else(RowRankingF32::invalid)?;
    Ok(!u32::try_from(key).map_err(|_| RowRankingF32::invalid())?)
}

pub(super) fn select(
    row: &[f32], descending: bool, ids: &mut [u32], scores: &mut [u32],
) -> Result<(), TensorComputeError> {
    let count = ids.len();
    if count == 0 || count > row.len() || count != scores.len() {
        return Err(RowRankingF32::invalid());
    }
    // C0 admits the complete ordinal range before allocating either span.
    for i in 0..count {
        ids[i] = i as u32;
        scores[i] = score(descending, row[i])?;
    }
    let mut top = Heap { ids, scores: Some(scores), source: &[] };
    top.build();
    for (i,&x) in row.iter().enumerate().skip(count) {
        top.insert(i as u32, score(descending, x)?);
    }
    top.ordered();
    Ok(())
}

// Bound the levels visited by build, replacement and ordered extraction.
// A heap has floor(k/2) internal nodes, at most n-k replacements and k-1
// extractions. Compare against the admitted full radix row passes. These
// are work bounds, not latency estimates. No empirical crossover is pinned.
pub(super) fn admissible(width: usize, count: usize, passes: usize) -> bool {
    if count == 0 || count >= width {
        return false;
    }
    let sinks = width as u128 - 1 + (count / 2) as u128;
    sinks * u128::from(count.ilog2()) <= width as u128 * passes as u128
}
