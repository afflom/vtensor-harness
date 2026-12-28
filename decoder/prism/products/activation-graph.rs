#![cfg_attr(not(prism_nonlinear), no_std)]
//! Checked graph views over the activation laws shared by the vTensor
//! plugin, the browser worker and the allocation-free firmware provider.
mod ops;

pub fn normalize(x: &mut [f32], width: usize, epsilon: f32) -> Option<()> {
    use core::cell::Cell;
    if width == 0 || x.is_empty() || x.len() % width != 0 {
        return None;
    }
    for row in x.chunks_exact_mut(width) {
        let cells = Cell::from_mut(row).as_slice_of_cells();
        ops::rms(
            width,
            epsilon,
            |i| Some(cells[i].get()),
            |i, value| {
                cells[i].set(value);
                Some(())
            },
        )?;
    }
    Some(())
}

pub fn gate(x: &mut [f32]) -> Option<()> {
    for value in x {
        *value = ops::sigmoid(*value)?;
    }
    Some(())
}

pub fn mix(x: &[f32], gate: &[f32], scale: f32, y: &mut [f32]) -> Option<()> {
    let n = y.len();
    if n == 0 || x.len() != gate.len() || x.len() % n != 0 {
        return None;
    }
    for (i, dst) in y.iter_mut().enumerate() {
        *dst = ops::hyper(x.len() / n, true, scale, |h| {
            let j = h * n + i;
            Some((x[j], gate[j]))
        })?;
    }
    Some(())
}

// State, key, value, query and result belong to one head. The compiler
// proves that the readout consumes this successor and its query is ready.
pub fn advance(
    state: &mut [f32],
    key: &[f32],
    value: &[f32],
    log_decay: f32,
    gain: f32,
    query: &[f32],
    output: &mut [f32],
) -> Option<()> {
    let d = ops::Delta {
        key,
        value,
        log_decay: &[log_decay],
        gain,
    };
    ops::delta(d, state, &mut [0.0], Some((query, output)))
}

#[cfg(all(target_arch = "wasm32", not(prism_nonlinear)))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[cfg(target_arch = "wasm32")]
mod wire {
    use core::mem::{align_of, size_of};
    // The instance has no imports, no allocator and no concurrent users.
    // Only one mutable span is formed, and no address crosses a call.
    fn dispatch(n: usize, run: impl FnOnce(&mut [f32]) -> Option<()>) -> bool {
        unsafe extern "C" {
            static __heap_base: u8;
        }
        let start = core::ptr::addr_of!(__heap_base) as usize;
        let end = (core::arch::wasm32::memory_size::<0>() as u64) << 16;
        if n == 0
            || n > isize::MAX as usize / size_of::<f32>()
            || start == 0
            || start % align_of::<f32>() != 0
            || start as u64 + (n * size_of::<f32>()) as u64 > end
        {
            return false;
        }
        // SAFETY: the checks above cover the entire host-owned guest span.
        let x = unsafe { core::slice::from_raw_parts_mut(start as *mut f32, n) };
        run(x).is_some()
    }
    #[no_mangle]
    pub extern "C" fn rms(n: usize, width: usize, eps: f32) -> bool {
        dispatch(n, |x| super::normalize(x, width, eps))
    }
    #[no_mangle]
    pub extern "C" fn sigmoid(n: usize) -> bool {
        dispatch(n, super::gate)
    }
    #[no_mangle]
    pub extern "C" fn hyper(n: usize, width: usize, scale: f32) -> bool {
        let Some(words) = n.checked_mul(2).and_then(|v| v.checked_add(width)) else {
            return false;
        };
        dispatch(words, |x| {
            let (x, y) = x.split_at_mut(2 * n);
            let (x, w) = x.split_at(n);
            super::mix(x, w, scale, y)
        })
    }
    #[no_mangle]
    pub extern "C" fn delta(n: usize, g: f32, gain: f32) -> bool {
        let Some(words) = n.checked_add(4).and_then(|v| v.checked_mul(n)) else {
            return false;
        };
        dispatch(words, |x| {
            let (state, rest) = x.split_at_mut(n * n);
            let (inputs, out) = rest.split_at_mut(3 * n);
            let (key, rest) = inputs.split_at(n);
            let (value, query) = rest.split_at(n);
            super::advance(state, key, value, g, gain, query, out)
        })
    }
    #[cfg(prism_nonlinear)]
    #[no_mangle]
    pub extern "C" fn spectrum(
        n: usize,
        width: usize,
        dims: u32,
        base: f32,
        position: i32,
    ) -> bool {
        dispatch(n, |x| {
            super::nonlinear::rotate(x, width, dims, base, position)
        })
    }
    #[cfg(prism_nonlinear)]
    #[no_mangle]
    pub extern "C" fn silu(n: usize, width: usize) -> bool {
        dispatch(n, |x| super::nonlinear::vector(x, None, width))
    }
    #[cfg(prism_nonlinear)]
    #[no_mangle]
    pub extern "C" fn swiglu(n: usize, width: usize) -> bool {
        let Some(words) = n.checked_mul(2) else {
            return false;
        };
        dispatch(words, |x| {
            let (a, b) = x.split_at_mut(n);
            super::nonlinear::vector(a, Some(b), width)
        })
    }
    #[cfg(prism_nonlinear)]
    #[no_mangle]
    pub extern "C" fn softmax(n: usize, width: usize) -> bool {
        dispatch(n, |x| super::nonlinear::normalize(x, width))
    }
    #[cfg(prism_nonlinear)]
    #[no_mangle]
    pub extern "C" fn softplus(n: usize) -> bool {
        dispatch(n, super::nonlinear::smooth)
    }
}
#[cfg(prism_nonlinear)]
mod nonlinear;
