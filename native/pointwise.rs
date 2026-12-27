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
            GGML_OP_MUL | GGML_OP_ADD | GGML_OP_SSM_CONV | GGML_OP_SCALE | GGML_OP_REPEAT
            | GGML_OP_CONCAT => true,
            GGML_OP_DSV4_HC_POST => {
                t.source(2).is_some_and(|p| p.ty == t.ty)
                    && t.source(3).is_none_or(|c| c.ty == t.ty)
            }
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
    tensor_fields!([Some(x), right] = t.inputs()?);
    for input in [Some(&x), right.as_ref()].into_iter().flatten() {
        require_tensor(input.ne.iter().all(|&n| n > 0))?;
    }
    let convolution = t.op == GGML_OP_SSM_CONV;
    let glu = t.op == GGML_OP_GLU;
    let split = glu && right.is_none();
    let post = t.op == GGML_OP_DSV4_HC_POST;
    let [factor, mixing] = if post {
        t.map_sources(2, TensorInput::new)?
    } else {
        [None, None]
    };
    let axis = t.op_params[0] as usize;
    if post {
        let [width, streams, tokens, _] = t.ne;
        require_tensor(
            t.ne[3] == 1
                && x.ne == [width, tokens, 1, 1]
                && right.as_ref().is_some_and(|r| r.ne == t.ne)
                && factor
                    .as_ref()
                    .is_some_and(|f| f.ne == [streams, tokens, 1, 1])
                && mixing
                    .as_ref()
                    .is_none_or(|m| m.ne == [streams, streams, tokens, 1]),
        )?;
    } else if t.op == GGML_OP_CONCAT {
        let y = right.as_ref().ok_or(InvalidTensor)?;
        require_tensor(
            axis < dims.len()
                && (0..dims.len()).all(|i| {
                    if axis == i {
                        x.ne[i].checked_add(y.ne[i]) == Some(t.ne[i])
                    } else {
                        x.ne[i] == t.ne[i] && y.ne[i] == t.ne[i]
                    }
                }),
        )?;
    } else if t.op == GGML_OP_REPEAT {
        require_tensor(t.ne.iter().zip(x.ne).all(|(&a, b)| a % b == 0))?;
    } else if convolution {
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
        if matches!(t.op, GGML_OP_MUL | GGML_OP_ADD) || glu {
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
    let scale = f32::from_bits(t.op_params[0] as u32);
    let bias = f32::from_bits(t.op_params[1] as u32);
    let dest = graph_tensor_region(t, bytes)?;
    let dense_out = dense(t, size_of::<f32>()) == Some(bytes);
    let independent = |a: &TensorInput| {
        let p = a.bytes.as_ptr() as usize;
        let q = dest as usize;
        p + a.bytes.len() <= q || q + bytes <= p
    };
    // A dense, independent span can be written directly. Strided aliases
    // stage every output until all readers have joined, as before.
    let direct = dense_out
        && dest.cast::<f32>().is_aligned()
        && [Some(&x), right.as_ref(), factor.as_ref(), mixing.as_ref()]
            .into_iter()
            .flatten()
            .all(independent);
    let mut staged;
    let values = if direct {
        // SAFETY: checked aligned n-word region, disjoint from every input.
        unsafe { std::slice::from_raw_parts_mut(dest.cast::<f32>(), count) }
    } else {
        staged = workspace(count as u64, 0f32)?;
        &mut staged[..]
    };
    let contiguous = |a: &TensorInput| a.nb[0] == size_of::<f32>();
    let flat = contiguous(&x)
        && right.as_ref().is_none_or(contiguous)
        && matches!(
            op,
            GGML_OP_ADD | GGML_OP_MUL | GGML_OP_SCALE | GGML_OP_UNARY | GGML_OP_GLU
        );
    // Partition by output row. A single-row map runs in place on the
    // submitter and vector groups never straddle a worker boundary.
    team.fill_rows(values, width, |start, chunk| {
        if flat {
            let mut done = 0;
            while done < chunk.len() {
                let i = start + done;
                let lane = i % width;
                let row = i / width;
                let batch = row / rows;
                let coord = [lane, row % rows, batch % channels, batch / channels];
                let at = offset(&x, coord);
                let mut len = (chunk.len() - done).min(width - lane);
                let (other, bt) = if let Some(y) = right.as_ref() {
                    let w = y.ne[0] as usize;
                    len = len.min(w - lane % w);
                    (y, offset(y, coord))
                } else {
                    (&x, if split { at + width * x.nb[0] } else { at })
                };
                let bytes = len * size_of::<f32>();
                let a = x
                    .region(at as u64, bytes)?
                    .as_chunks::<{ size_of::<f32>() }>()
                    .0;
                let b = other
                    .region(bt as u64, bytes)?
                    .as_chunks::<{ size_of::<f32>() }>()
                    .0;
                let dst = &mut chunk[done..done + len];
                let read = f32::from_ne_bytes;
                match op {
                    GGML_OP_ADD => {
                        for ((out, &a), &b) in dst.iter_mut().zip(a).zip(b) {
                            *out = read(a) + read(b);
                        }
                    }
                    GGML_OP_MUL => {
                        for ((out, &a), &b) in dst.iter_mut().zip(a).zip(b) {
                            *out = read(a) * read(b);
                        }
                    }
                    GGML_OP_SCALE => {
                        for (out, &a) in dst.iter_mut().zip(a) {
                            let v = read(a) * scale;
                            *out = if bias == 0.0 { v } else { v + bias };
                        }
                    }
                    GGML_OP_UNARY if variant == GGML_UNARY_OP_SIGMOID => {
                        for (out, &a) in dst.iter_mut().zip(a) {
                            *out = ops::sigmoid(read(a)).ok_or(InvalidTensor)?;
                        }
                    }
                    _ => {
                        let (a, b) = if glu && swapped { (b, a) } else { (a, b) };
                        let live = vector_end.saturating_sub(lane).min(len);
                        let mut j = 0;
                        while j + VECTOR <= live {
                            let inputs = core::array::from_fn(|k| read(a[j + k]));
                            let ys = if glu {
                                map_vector::<0>(inputs, core::array::from_fn(|k| read(b[j + k])))?
                            } else {
                                map_vector::<1>(inputs, [1.0; VECTOR])?
                            };
                            dst[j..j + VECTOR].copy_from_slice(&ys);
                            j += VECTOR;
                        }
                        for k in j..len {
                            let (x, y) = (read(a[k]), if glu { read(b[k]) } else { 1.0 });
                            dst[k] = if k < live {
                                vector_activation(u64::from(!glu), x, y)?
                            } else if glu {
                                linear::swiglu_f32(x, y)?
                            } else {
                                linear::silu_f32(x)?
                            };
                        }
                    }
                }
                done += len;
            }
            return Ok(());
        }
        // A post-gate and the addressed residual row are shared by every
        // coordinate of the stream. A worker may start or end inside a row.
        if post {
            let residual = right.as_ref().ok_or(InvalidTensor)?;
            let gates = factor.as_ref().ok_or(InvalidTensor)?;
            let mut done = 0;
            while done < chunk.len() {
                let first = start + done;
                let col = first % width;
                let stream = (first / width) % rows;
                let position = first / width / rows;
                let end = done + (width - col).min(chunk.len() - done);
                let dst = &mut chunk[done..end];
                let g = word(gates, stream * gates.nb[0] + position * gates.nb[1])?;
                let base = position * x.nb[1] + col * x.nb[0];
                for (j, v) in dst.iter_mut().enumerate() {
                    *v = word(&x, base + j * x.nb[0])? * g;
                }
                let row = position * residual.nb[2] + col * residual.nb[0];
                if let Some(m) = mixing.as_ref() {
                    for src in 0..rows {
                        let coeff = word(m, position * m.nb[2] + src * m.nb[1] + stream * m.nb[0])?;
                        let at = row + src * residual.nb[1];
                        for (j, v) in dst.iter_mut().enumerate() {
                            *v += word(residual, at + j * residual.nb[0])? * coeff;
                        }
                    }
                } else {
                    let at = row + stream * residual.nb[1];
                    for (j, v) in dst.iter_mut().enumerate() {
                        *v += word(residual, at + j * residual.nb[0])?;
                    }
                }
                done = end;
            }
            return Ok(());
        }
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
            if op == GGML_OP_CONCAT && coords[axis] >= x.ne[axis] as usize {
                let y = right.as_ref().ok_or(InvalidTensor)?;
                let mut source = coords;
                source[axis] -= x.ne[axis] as usize;
                *out = word(y, offset(y, source))?;
                continue;
            }
            let at = offset(&x, coords);
            let a = word(&x, at)?;
            *out = match op {
                GGML_OP_REPEAT | GGML_OP_CONCAT => a,
                GGML_OP_SCALE => {
                    if bias == 0.0 {
                        a * scale
                    } else {
                        a * scale + bias
                    }
                }
                GGML_OP_ADD => {
                    let b = right.as_ref().ok_or(InvalidTensor)?;
                    a + word(b, offset(b, coords))?
                }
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
    if direct {
        return Ok(());
    }
    if dense_out {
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
