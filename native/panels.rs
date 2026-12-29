//! A column holds one reduction coordinate for every distinct activation.
//! Slots are addresses in this column, independent of physical output order.
//! The ordered reduction is private to each destination. Only the coefficient
//! is shared, including when a routed operand selects non-adjacent columns.
#[inline]
pub(super) fn contract<X, W, S>(
    source: &[u8],
    stride: usize,
    columns: &[Vec<X>],
    slots: &[usize],
    sums: &mut [S],
    read: impl Fn(&[u8]) -> Option<W>,
    apply: impl Fn(&mut S, &W, &X),
) -> Option<()> {
    let first = *slots.first()?;
    if stride == 0 || source.is_empty() || slots.len() != sums.len() {
        return None;
    }
    // With one distinct activation both traversals have the same linear
    // address order. Collapse the unit axis, including the worker grant.
    if let ([input], [0], [sum]) = (columns, slots, &mut *sums) {
        if source.len() == stride.checked_mul(input.len())? {
            for (block, x) in source.chunks_exact(stride).zip(input) {
                apply(sum, &read(block)?, x);
            }
            return Some(());
        }
    }
    if source.len() != stride.checked_mul(columns.len())? {
        return None;
    }
    let end = first.checked_add(slots.len())?;
    let contiguous = slots.iter().copied().eq(first..end);
    for (block, inputs) in source.chunks_exact(stride).zip(columns) {
        let weight = read(block)?;
        if contiguous {
            for (sum, x) in sums.iter_mut().zip(inputs.get(first..end)?) {
                apply(sum, &weight, x);
            }
        } else {
            for (sum, &slot) in sums.iter_mut().zip(slots) {
                apply(sum, &weight, inputs.get(slot)?);
            }
        }
    }
    Some(())
}
