use verdant_tensor::linear;
macro_rules! unary {
    ($name:ident, $op:ident) => {
        #[no_mangle]
        pub extern "C" fn $name(value: f32) -> f32 {
            linear::$op(value).unwrap_or_else(|_| core::arch::wasm32::unreachable())
        }
    };
}
unary!(prism_exp, exponential_f32);
unary!(prism_silu, silu_f32);
#[no_mangle]
pub extern "C" fn prism_sigmoid(x: f32) -> f32 {
    ops::sigmoid(x).unwrap_or_else(|| core::arch::wasm32::unreachable())
}
unary!(prism_softplus, softplus_f32);

enum BackendError {
    InvalidTensor,
}
impl BackendError {
    fn overflow<T>(_: T) -> Self {
        Self::InvalidTensor
    }
}
include!("vector.rs");

// The vTensor typed kernel defines profile 1 for ungated SiLU and 0 for SwiGLU.
#[no_mangle]
pub extern "C" fn prism_vector_silu(value: f32) -> f32 {
    vector_activation(1, value, 1.0).unwrap_or_else(|_| core::arch::wasm32::unreachable())
}
#[no_mangle]
pub extern "C" fn prism_vector_swiglu(value: f32, gate: f32) -> f32 {
    vector_activation(0, value, gate).unwrap_or_else(|_| core::arch::wasm32::unreachable())
}

mod ops;
mod rows;
mod scores;

// GGML assigns a disjoint working state and scratch to each active head.
// A null query/output pair denotes replay of a previously admitted token.
#[no_mangle]
pub unsafe extern "C" fn prism_delta(
    n: usize,
    state: *mut f32,
    scratch: *mut f32,
    k: *const f32,
    v: *const f32,
    g: *const f32,
    gates: usize,
    gain: f32,
    q: *const f32,
    output: *mut f32,
) {
    use core::slice::{from_raw_parts as input, from_raw_parts_mut as work};
    assert!(n > 0 && (gates == 1 || gates == n) && q.is_null() == output.is_null());
    let projection = (!q.is_null()).then(|| (input(q, n), work(output, n)));
    let d = ops::Delta {
        key: input(k, n),
        value: input(v, n),
        log_decay: input(g, gates),
        gain,
    };
    ops::delta(
        d,
        work(state, n.checked_mul(n).unwrap()),
        work(scratch, gates),
        projection,
    )
    .unwrap_or_else(|| core::arch::wasm32::unreachable());
}

unsafe fn lane(ptr: *const u8, bf16: bool) -> f32 {
    if bf16 {
        f32::from_bits(u32::from(ptr.cast::<u16>().read_unaligned()) << u16::BITS)
    } else {
        ptr.cast::<f32>().read_unaligned()
    }
}

// Use individual raw accesses for legal in-place views. GGML owns the
// complete row, including weights of a fused F32 multiply when present.
#[no_mangle]
pub unsafe extern "C" fn prism_rms(
    n: usize,
    eps: f32,
    x: *const u8,
    y: *mut u8,
    w: *const f32,
    bf16: bool,
) {
    let size = if bf16 {
        size_of::<u16>()
    } else {
        size_of::<f32>()
    };
    ops::rms(
        n,
        eps,
        |i| Some(lane(x.add(size * i), bf16)),
        |i, v| {
            if bf16 {
                let bits = v.to_bits();
                let tie = (bits >> u16::BITS) & 1;
                let bias = u32::from(u16::MAX) >> 1;
                y.cast::<u16>()
                    .add(i)
                    .write_unaligned(((bits + bias + tie) >> u16::BITS) as u16);
            } else {
                let out = if w.is_null() {
                    v
                } else {
                    v * w.add(i).read_unaligned()
                };
                y.cast::<f32>().add(i).write_unaligned(out);
            }
            Some(())
        },
    )
    .unwrap_or_else(|| core::arch::wasm32::unreachable());
}

#[no_mangle]
pub unsafe extern "C" fn prism_hyper(
    count: usize,
    scale: f32,
    gated: bool,
    bf16: bool,
    x: *const u8,
    dx: usize,
    w: *const u8,
    dw: usize,
) -> f32 {
    ops::hyper(count, gated, scale, |h| {
        Some((lane(x.add(h * dx), bf16), lane(w.add(h * dw), bf16)))
    })
    .unwrap_or_else(|| core::arch::wasm32::unreachable())
}

// GGML guarantees contiguous rows, but Q8 intermediates may be unaligned.
#[no_mangle]
pub unsafe extern "C" fn prism_ordered(n: usize, a: *const f32, b: *const f32) -> f32 {
    assert!(a.is_aligned() && b.is_aligned());
    let left = core::slice::from_raw_parts(a, n);
    let right = core::slice::from_raw_parts(b, n);
    rows::ordered(rows::ORDERED, left, right).unwrap_or_else(|| core::arch::wasm32::unreachable())
}

// GGML supplies a row of complete pairs and its position in each active
// axis. Use the pinned vTensor spectrum for every head, including YaRN.
#[no_mangle]
pub unsafe extern "C" fn prism_rotary_cache(
    dst: *mut f32,
    width: usize,
    dims: u32,
    context: i32,
    base: f32,
    scale: f32,
    extension: f32,
    magnitude: f32,
    fast: f32,
    slow: f32,
    truncate: bool,
    inverse: bool,
    positions: *const i32,
    sections: *const i32,
    interleave: bool,
    vision: bool,
    factors: *const f32,
) {
    let spectrum = linear::RotarySpectrum::new(linear::RotaryParameters {
        dimensions: dims,
        context,
        base,
        frequency_scale: scale,
        extension,
        magnitude,
        rotations: [fast, slow],
        truncate,
    })
    .unwrap_or_else(|_| core::arch::wasm32::unreachable());
    // The four GGML M-RoPE axes are time, height, width and the extra axis.
    let input = &*positions.cast::<[i32; 4]>();
    let initial = input
        .map(|p| linear::signed_word_f32(p).unwrap_or_else(|_| core::arch::wasm32::unreachable()));
    let mut phase = initial;
    let axes = if sections.is_null() {
        None
    } else {
        Some((&*sections.cast::<[i32; 4]>()).map(|n| usize::try_from(n).unwrap()))
    };
    let pairs = core::slice::from_raw_parts_mut(dst, width).chunks_exact_mut(2);
    for (lane, pair) in pairs.enumerate() {
        let mut axis = 0;
        if let Some(sizes) = axes {
            let sector = lane % sizes.iter().sum::<usize>();
            let mut end = 0;
            for (i, n) in sizes.iter().enumerate() {
                if vision && sector == end {
                    phase[i] = initial[i];
                }
                end += n;
                if sector < end {
                    axis = i;
                    break;
                }
            }
            if interleave {
                let spatial = sizes.len() - 1;
                let i = sector % spatial;
                axis = if sector / spatial < sizes[i] {
                    i
                } else {
                    spatial
                };
            }
        }
        let factor = if factors.is_null() {
            1.0
        } else {
            *factors.add(lane)
        };
        let (cos, sin) = spectrum
            .weights(phase[axis], factor, lane as u32, inverse)
            .unwrap_or_else(|_| core::arch::wasm32::unreachable());
        pair[0] = cos;
        pair[1] = sin;
        for p in &mut phase {
            *p = spectrum
                .advance(*p)
                .unwrap_or_else(|_| core::arch::wasm32::unreachable());
        }
    }
}

#[no_mangle]
pub unsafe extern "C" fn prism_contract(n: usize, a: *const f32, b: *const f32) -> f32 {
    assert!(a.is_aligned() && b.is_aligned());
    ops::contract(
        core::slice::from_raw_parts(a, n),
        core::slice::from_raw_parts(b, n),
    )
    .unwrap_or_else(|| core::arch::wasm32::unreachable())
}

// The pinned GGML F16 key profile takes binary32 queries. Decode only
// the key and preserve the ordered binary64 reduction of binary32 terms.
#[no_mangle]
pub unsafe extern "C" fn prism_half_dot(n: usize, k: *const u8, q: *const f32) -> f32 {
    let bytes = core::slice::from_raw_parts(k, n * size_of::<u16>());
    assert!(q.is_aligned());
    let query = core::slice::from_raw_parts(q, n);
    let mut sum = 0.0f64;
    for (a, &b) in bytes.chunks_exact(size_of::<u16>()).zip(query) {
        let a = rows::half(a).unwrap_or_else(|| core::arch::wasm32::unreachable());
        sum += f64::from(a * b);
    }
    sum as f32
}

macro_rules! grouped {
    ($name:ident, $kind:ident) => {
        #[no_mangle]
        pub unsafe extern "C" fn $name(
            n: usize,
            stride: usize,
            weights: *const u8,
            input: *const linear::GroupedQ8Block,
            input_stride: usize,
        ) -> f32 {
            let format = rows::Encoding::$kind;
            assert_eq!(input_stride, size_of::<linear::GroupedQ8Block>());
            assert_eq!(stride, format.bytes());
            assert!(n > 0 && n.is_multiple_of(rows::LANES));
            let count = n / rows::LANES;
            let bytes = core::slice::from_raw_parts(weights, count.checked_mul(stride).unwrap());
            let mut sum = rows::Accumulator::default();
            for (i, data) in bytes.chunks_exact(stride).enumerate() {
                let weight = rows::Block::prepare(format, data)
                    .unwrap_or_else(|| core::arch::wasm32::unreachable());
                let x = input.add(i).read_unaligned();
                sum.apply(&weight, x.scale, &x.codes, &x.sums);
            }
            sum.finish()
                .unwrap_or_else(|| core::arch::wasm32::unreachable())
        }
    };
}
grouped!(prism_q4_k, AffineFour);
grouped!(prism_q5_k, AffineFive);
grouped!(prism_q6_k, SignedSix);

macro_rules! expert {
    ($name:ident, $kind:ident) => {
        #[no_mangle]
        pub unsafe extern "C" fn $name(
            n: usize,
            stride: usize,
            weights: *const u8,
            input: *const linear::GroupedQ8Block,
            input_stride: usize,
        ) -> f32 {
            let format = rows::Grid::$kind;
            assert_eq!(input_stride, size_of::<linear::GroupedQ8Block>());
            assert_eq!(stride, format.bytes());
            assert!(n > 0 && n.is_multiple_of(rows::LANES));
            let count = n / rows::LANES;
            let bytes = core::slice::from_raw_parts(weights, count.checked_mul(stride).unwrap());
            let mut sum = 0.0;
            for (i, data) in bytes.chunks_exact(stride).enumerate() {
                let weight = rows::Expert::prepare(format, data)
                    .unwrap_or_else(|| core::arch::wasm32::unreachable());
                let x = input.add(i).read_unaligned();
                sum += weight.term(x.scale, &x.codes);
            }
            format
                .normalize(sum)
                .unwrap_or_else(|| core::arch::wasm32::unreachable())
        }
    };
}
expert!(prism_iq3_s, Explicit);
expert!(prism_iq3_xxs, Indexed);

#[no_mangle]
pub unsafe extern "C" fn prism_q8_0(
    n: usize,
    stride: usize,
    weights: *const u8,
    input: *const u8,
    input_stride: usize,
) -> f32 {
    assert_eq!(input_stride, rows::Q8_BYTES);
    assert_eq!(stride, rows::Q8_BYTES);
    assert!(n > 0 && n.is_multiple_of(rows::Q8_WIDTH));
    let bytes = (n / rows::Q8_WIDTH).checked_mul(stride).unwrap();
    let w = core::slice::from_raw_parts(weights, bytes);
    let a = core::slice::from_raw_parts(input, bytes);
    let mut sum = 0.0;
    for (data, activation) in w.chunks_exact(stride).zip(a.chunks_exact(input_stride)) {
        let weight = rows::Q8::prepare(data).unwrap_or_else(|| core::arch::wasm32::unreachable());
        let (scale, codes) = activation
            .split_first_chunk::<{ size_of::<u16>() }>()
            .unwrap();
        let lanes: &[u8; rows::Q8_WIDTH] = codes.try_into().unwrap();
        sum += weight
            .term(u16::from_le_bytes(*scale), &lanes.map(|x| x as i8))
            .unwrap_or_else(|| core::arch::wasm32::unreachable());
    }
    assert!(sum.is_finite());
    sum
}
