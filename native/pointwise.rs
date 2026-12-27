// Lower admitted binary32 maps into a single pass over their logical output.
// Reads use the source strides, including broadcast or sliding dimensions.
// Publish only after all borrows end so the same plan serves in-place views.
use super::*;
use declarations::*;
use BackendError::{InvalidTensor, Overflow};

pub(super) fn supports(t: &Tensor) -> bool {
    t.ty == GGML_TYPE_F32
        && t.source(0).is_some_and(|a| a.ty == t.ty)
        && t.source(1).is_none_or(|b| b.ty == t.ty)
        && match t.op {
            GGML_OP_MUL | GGML_OP_SSM_CONV => true,
            GGML_OP_UNARY => matches!(t.op_params[0], GGML_UNARY_OP_SIGMOID | GGML_UNARY_OP_SILU),
            GGML_OP_GLU => t.op_params[0] == GGML_GLU_OP_SWIGLU,
            _ => false,
        }
}

fn word(input: &TensorInput<'_>, at: usize) -> Result<f32, BackendError> {
    Ok(f32::from_ne_bytes(input.word(at as u64)?))
}

fn offset(t: &TensorInput<'_>, coords: [usize; 4]) -> usize {
    // tensor_layout has checked the byte span. GGML repeats whole axes.
    coords
        .iter()
        .zip(t.ne)
        .zip(t.nb)
        .map(|((&i, n), stride)| (i % n as usize) * stride)
        .sum()
}

pub(super) fn execute(team: &threadpool::Execution, t: &Tensor) -> Result<(), BackendError> {
    require_tensor(t.ne.iter().all(|&n| n > 0))?;
    let bytes = tensor_span(t)?;
    let dims = t.ne.map(|n| n as usize);
    let [width, rows, channels, _] = dims;
    let count = dims
        .into_iter()
        .try_fold(1usize, |len, n| len.checked_mul(n))
        .ok_or(Overflow)?;
    let mut values = workspace(count as u64, 0f32)?;
    tensor_fields!([Some(x), right] = t.inputs()?);
    for input in [Some(&x), right.as_ref()].into_iter().flatten() {
        require_tensor(input.ne.iter().all(|&n| n > 0))?;
    }
    let convolution = t.op == GGML_OP_SSM_CONV;
    let glu = t.op == GGML_OP_GLU;
    let split = glu && right.is_none();
    if convolution {
        let w = right.as_ref().ok_or(InvalidTensor)?;
        let taps = w.ne[0];
        require_tensor(
            w.ne == [taps, t.ne[0], 1, 1]
                && t.ne[3] == 1
                && x.ne
                    == [
                        t.ne[1].checked_add(taps - 1).ok_or(Overflow)?,
                        t.ne[0],
                        t.ne[2],
                        1,
                    ],
        )?;
    } else if split {
        require_tensor(
            x.ne[0] == t.ne[0].checked_mul(2).ok_or(Overflow)? && x.ne[1..] == t.ne[1..],
        )?;
    } else {
        require_tensor(x.ne == t.ne)?;
        if t.op == GGML_OP_MUL || glu {
            let y = right.as_ref().ok_or(InvalidTensor)?;
            require_tensor(
                t.ne.iter().zip(y.ne).all(|(&a, b)| a % b == 0) && (!glu || y.ne == x.ne),
            )?;
        }
    }
    // The pinned activation program restarts the SIMD128 group at every row.
    const LANES: usize = size_of::<u128>() / size_of::<f32>();
    let vector_end = width - width % LANES;
    let op = t.op;
    let variant = t.op_params[0];
    let swapped = t.op_params[1] != 0;
    team.fill(&mut values, |start, chunk| {
        for (j, out) in chunk.iter_mut().enumerate() {
            let i = start + j;
            let lane = i % width;
            let row = i / width;
            let token = row % rows;
            let batch = row / rows;
            if convolution {
                let w = right.as_ref().ok_or(InvalidTensor)?;
                let a = offset(&x, [token, lane, batch, 0]);
                let b = offset(w, [0, lane, 0, 0]);
                let mut sum = 0.0f32;
                for tap in 0..w.ne[0] as usize {
                    sum += word(&x, a + tap * x.nb[0])? * word(w, b + tap * w.nb[0])?;
                }
                *out = sum;
                continue;
            }
            let coords = [lane, token, batch % channels, batch / channels];
            let at = offset(&x, coords);
            let a = word(&x, at)?;
            *out = match op {
                GGML_OP_MUL => {
                    let b = right.as_ref().ok_or(InvalidTensor)?;
                    a * word(b, offset(b, coords))?
                }
                GGML_OP_UNARY if variant == GGML_UNARY_OP_SIGMOID => {
                    ops::sigmoid(a).ok_or(InvalidTensor)?
                }
                GGML_OP_UNARY if lane < vector_end => vector_activation(1, a, 1.0)?,
                GGML_OP_UNARY => linear::silu_f32(a)?,
                GGML_OP_GLU => {
                    let b = match right.as_ref() {
                        Some(y) => word(y, offset(y, coords))?,
                        None => word(&x, at + width * x.nb[0])?,
                    };
                    let (input, gate) = if swapped { (b, a) } else { (a, b) };
                    if lane < vector_end {
                        vector_activation(0, input, gate)?
                    } else {
                        linear::swiglu_f32(input, gate)?
                    }
                }
                _ => return Err(InvalidTensor),
            };
        }
        Ok(())
    })?;
    let dest = graph_tensor_region(t, bytes)?;
    if dense(t, size_of::<f32>()) == Some(bytes) {
        // SAFETY: the validated dense output holds exactly count staged words.
        unsafe { write_row(dest, &values) };
    } else {
        // A strided destination can alias a source. All source reads have
        // completed. Validate the last reachable byte before any stores.
        let end = dims
            .iter()
            .zip(t.nb)
            .try_fold(size_of::<f32>(), |end, (&n, stride)| {
                end.checked_add((n - 1).checked_mul(stride)?)
            })
            .ok_or(Overflow)?;
        require_tensor(end <= bytes)?;
        for (mut i, word) in values.iter().enumerate() {
            let mut at = 0;
            for (n, stride) in dims.into_iter().zip(t.nb) {
                at += (i % n) * stride;
                i /= n;
            }
            // SAFETY: each addressed word ends at or before the checked end.
            unsafe { dest.add(at).cast::<f32>().write_unaligned(*word) };
        }
    }
    Ok(())
}
