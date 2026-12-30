//! GGML binding for dense ordered results. The C4 admission has already
//! established operation semantics. Only disjoint storage can be borrowed.
use super::{
    declarations::*, dense, require_tensor, tensor_span, view, BackendError, Tensor, TensorInput,
};
#[path = "spans.rs"]
mod spans;
use spans::{Layout, Plan, Selection};

fn layout(t: &Tensor) -> Layout<4> {
    Layout {
        shape: t.ne.map(|n| n as usize),
        stride: t.nb,
    }
}

pub(super) fn execute(t: &Tensor, destination: *mut u8) -> Result<bool, BackendError> {
    use BackendError::{InvalidTensor, Overflow};
    if !matches!(t.op, GGML_OP_CPY | GGML_OP_CONT | GGML_OP_GET_ROWS) {
        return Ok(false);
    }
    let source = t.source(0).ok_or(InvalidTensor)?;
    let codec = match (source.ty, t.ty) {
        (GGML_TYPE_F32, GGML_TYPE_F32) | (GGML_TYPE_I32, GGML_TYPE_I32) => None,
        (GGML_TYPE_F16, GGML_TYPE_F32) => Some(view::View::Half),
        (GGML_TYPE_BF16, GGML_TYPE_F32) => Some(view::View::Brain),
        _ => return Ok(false),
    };
    let unit = size_of::<f32>();
    let word = if codec.is_some() {
        size_of::<u16>()
    } else {
        unit
    };
    let Some(bytes) = dense(t, unit) else {
        return Ok(false);
    };
    require_tensor(bytes <= isize::MAX as usize && tensor_span(t)? == bytes)?;
    let end = destination.addr().checked_add(bytes).ok_or(Overflow)?;
    let disjoint = |input: &[u8]| {
        input.as_ptr().addr() >= end
            || input
                .as_ptr()
                .addr()
                .checked_add(input.len())
                .is_some_and(|n| n <= destination.addr())
    };
    let from = TensorInput::new(source)?;
    if !disjoint(from.bytes) || !destination.cast::<f32>().is_aligned() {
        return Ok(false);
    }
    let selection = if t.op == GGML_OP_GET_ROWS {
        if source.nb[0] != word {
            return Ok(false);
        }
        let ids = t.source(1).ok_or(InvalidTensor)?;
        require_tensor(
            ids.ty == GGML_TYPE_I32 && t.ne == [source.ne[0], ids.ne[0], ids.ne[1], ids.ne[2]],
        )?;
        let indices = TensorInput::new(ids)?.bytes;
        if !disjoint(indices) {
            return Ok(false);
        }
        Some(Selection {
            layout: layout(ids),
            indices,
        })
    } else {
        None
    };
    let plan = Plan::resolve(
        layout(source),
        from.bytes.len(),
        word,
        selection,
        bytes / unit,
    )
    .ok_or(InvalidTensor)?;
    // SAFETY: the graph owns this exact, aligned, dense output. Both borrowed
    // inputs are disjoint from it. Chunks partition the destination in order.
    // Copy bytes without interpreting the old contents of the result.
    let output = unsafe { std::slice::from_raw_parts_mut(destination, bytes) };
    for (span, target) in plan
        .spans()
        .zip(output.chunks_exact_mut(plan.width() * unit))
    {
        let input = &from.bytes[span];
        if let Some(codec) = codec {
            // SAFETY: start and size are multiples of the binary32 word width.
            let row = unsafe {
                std::slice::from_raw_parts_mut(target.as_mut_ptr().cast::<f32>(), plan.width())
            };
            codec.decode(input, row).ok_or(InvalidTensor)?;
        } else {
            target.copy_from_slice(input);
        }
    }
    Ok(true)
}
