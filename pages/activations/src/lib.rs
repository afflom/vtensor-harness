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
unary!(prism_sigmoid, sigmoid_f32);
unary!(prism_softplus, softplus_f32);

enum BackendError {
    InvalidTensor,
}
impl BackendError {
    fn overflow<T>(_: T) -> Self {
        Self::InvalidTensor
    }
}
enum WordOperation {
    C1(u64),
}
fn word_value(WordOperation::C1(kind): WordOperation, a: u64, b: u64) -> Result<u64, BackendError> {
    linear::evaluate_f32_scalar(kind, f32::from_bits(a as u32), f32::from_bits(b as u32))
        .map(|v| u64::from(v.to_bits()))
        .map_err(BackendError::overflow)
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

// vTensor's recurrent state uses an exact UOR matrix product. Its reduction
// law differs from the rounded binary32 products of ordinary GGML weights.
// The caller supplies the state and the disjoint input and output slices.
#[no_mangle]
pub unsafe extern "C" fn prism_delta_product(
    width: usize,
    state: *const f32,
    input: *const f32,
    output: *mut f32,
) {
    use core::slice::{from_raw_parts, from_raw_parts_mut};
    let cells = width
        .checked_mul(width)
        .unwrap_or_else(|| core::arch::wasm32::unreachable());
    linear::multiply_matrix_rows_f32(
        width,
        width,
        1,
        from_raw_parts(state, cells),
        from_raw_parts(input, width),
        from_raw_parts_mut(output, width),
    )
    .unwrap_or_else(|_| core::arch::wasm32::unreachable());
}

mod rows;

// GGML guarantees contiguous rows, but Q8 intermediates may be unaligned.
#[no_mangle]
pub unsafe extern "C" fn prism_ordered(n: usize, a: *const f32, b: *const f32) -> f32 {
    assert!(a.is_aligned() && b.is_aligned());
    let left = core::slice::from_raw_parts(a, n);
    let right = core::slice::from_raw_parts(b, n);
    rows::ordered(rows::ORDERED, left, right).unwrap_or_else(|| core::arch::wasm32::unreachable())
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
