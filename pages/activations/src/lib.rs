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
