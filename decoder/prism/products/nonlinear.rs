//! Nonlinear laws bound to the pinned vTensor and Verdant programs.
//! The ordered binary32 scalar suffix belongs to each row, even if
//! several adjacent rows would together fill a SIMD register.
use verdant_tensor::linear;
// No allocation can race or alias provider-owned spans above __heap_base.
struct NoHeap;
unsafe impl std::alloc::GlobalAlloc for NoHeap {
    unsafe fn alloc(&self, _: std::alloc::Layout) -> *mut u8 {
        core::ptr::null_mut()
    }
    unsafe fn dealloc(&self, _: *mut u8, _: std::alloc::Layout) {
        core::arch::wasm32::unreachable()
    }
}
#[global_allocator]
static ALLOC: NoHeap = NoHeap;

enum BackendError {
    InvalidTensor,
}
impl BackendError {
    fn overflow<T>(_: T) -> Self {
        Self::InvalidTensor
    }
}
include!("vector.rs");

pub fn vector(x: &mut [f32], other: Option<&[f32]>, width: usize) -> Option<()> {
    if width == 0 || x.len() % width != 0 || other.is_some_and(|y| y.len() != x.len()) {
        return None;
    }
    for (i, row) in x.chunks_exact_mut(width).enumerate() {
        let y = other.map(|v| &v[i * width..][..width]);
        let (groups, suffix) = row.as_chunks_mut::<VECTOR>();
        for (j, lanes) in groups.iter_mut().enumerate() {
            *lanes = match y {
                Some(b) => map_vector::<0>(*lanes, b.as_chunks::<VECTOR>().0[j]),
                None => map_vector::<1>(*lanes, [1.; VECTOR]),
            }
            .ok()?;
        }
        for (j, a) in suffix.iter_mut().enumerate() {
            *a = match y {
                Some(b) => linear::swiglu_f32(*a, b[groups.len() * VECTOR + j]),
                None => linear::silu_f32(*a),
            }
            .ok()?;
        }
    }
    Some(())
}

pub fn normalize(x: &mut [f32], width: usize) -> Option<()> {
    if width == 0 || x.len() % width != 0 {
        return None;
    }
    for row in x.chunks_exact_mut(width) {
        linear::normalize_exponential_f32(row, None).ok()?;
    }
    Some(())
}

pub fn smooth(x: &mut [f32]) -> Option<()> {
    for v in x {
        *v = linear::softplus_f32(*v).ok()?;
    }
    Some(())
}

// WeightedPivot emits differences at or below zero. The first observation
// introduces the pivot without needing an exponential at negative infinity.
#[no_mangle]
pub extern "C" fn pivot_weight(x: f32) -> f32 {
    super::ops::exponential(x).unwrap_or(f32::NAN)
}

// Plain geometric NEOX rotation. Interpolation and extrapolation are
// absent from this law, so there is no original-context correction.
pub fn rotate(x: &mut [f32], width: usize, dims: u32, base: f32, position: i32) -> Option<()> {
    if width == 0
        || x.len() % width != 0
        || dims as usize > width
        || dims == 0
        || dims % 2 != 0
        || !base.is_finite()
        || base <= 0.
        || position < 0
    {
        return None;
    }
    let spectrum = linear::RotarySpectrum::new(linear::RotaryParameters {
        dimensions: dims,
        context: 0,
        base,
        frequency_scale: 1.,
        extension: 0.,
        magnitude: 1.,
        rotations: [0.; 2],
        truncate: false,
    })
    .ok()?;
    let mut phase = linear::signed_word_f32(position).ok()?;
    let half = dims as usize / 2;
    for j in 0..half {
        let (c, s) = spectrum.weights(phase, 1., j as u32, false).ok()?;
        for row in x.chunks_exact_mut(width) {
            let (a, b) = (row[j], row[j + half]);
            row[j] = a * c - b * s;
            row[j + half] = a * s + b * c;
        }
        phase = spectrum.advance(phase).ok()?;
    }
    Some(())
}

use super::ops::derived::project;

// Addresses are word offsets from the heap, not pointers issued to callers.
// The first four rows hold the key, value, query and projected result.
#[no_mangle]
pub extern "C" fn causal(n: usize, prior: usize, next: usize, log_decay: f32, gain: f32) -> bool {
    fn step(n: usize, prior: usize, next: usize, log_decay: f32, gain: f32) -> Option<()> {
        unsafe extern "C" {
            static __heap_base: u8;
        }
        let word = core::mem::size_of::<f32>();
        let start = core::ptr::addr_of!(__heap_base) as usize;
        let count = n.checked_mul(n)?;
        let io = n.checked_mul(4)?;
        let bytes = (core::arch::wasm32::memory_size::<0>() as u64) << 16;
        let end = prior.max(next).checked_add(count)?;
        if n == 0
            || start == 0
            || start % word != 0
            || prior.min(next) < io
            || prior.abs_diff(next) < count
            || end as u64 * word as u64 + start as u64 > bytes
            || count.max(io) > isize::MAX as usize / word
        {
            return None;
        }
        let base = start as *mut f32;
        // SAFETY: the heap-relative spans above are aligned, within linear
        // memory and mutually disjoint. This guest has no imports or allocator.
        let (work, source, dst) = unsafe {
            (
                core::slice::from_raw_parts_mut(base, io),
                core::slice::from_raw_parts(base.wrapping_add(prior), count),
                core::slice::from_raw_parts_mut(base.wrapping_add(next), count),
            )
        };
        let (inputs, out) = work.split_at_mut(3 * n);
        let (key, rest) = inputs.split_at(n);
        let (value, query) = rest.split_at(n);
        project(source, dst, key, value, query, log_decay, gain, out)
    }
    step(n, prior, next, log_decay, gain).is_some()
}
