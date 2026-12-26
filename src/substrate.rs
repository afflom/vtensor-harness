//! Local SIMD128 lowering of prism/simd.json. No imports, host effects or policy data.
#![no_std]

use core::arch::wasm32::*;
use core::mem::size_of;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    unreachable()
}

const LANES: usize = size_of::<v128>() / size_of::<u32>();
const VERTICES: usize = u32::BITS as usize;
type Column = [u32; VERTICES];

// One synchronous invocation per instance. The host copies inputs into the
// first two columns, then reads the result column before returning to JS.
static mut TABLE: [Column; 3] = [[0; VERTICES]; 3];

#[no_mangle]
pub extern "C" fn scratch() -> *mut u32 {
    core::ptr::addr_of_mut!(TABLE).cast()
}

#[no_mangle]
pub extern "C" fn query_substrate_lanes() -> usize {
    LANES
}

fn load(col: &Column, i: usize) -> v128 {
    // SAFETY: all offsets below are full vector blocks in fixed columns.
    unsafe { v128_load(col.as_ptr().add(i).cast()) }
}

#[no_mangle]
pub extern "C" fn verify_kappa_simd() -> bool {
    let [left, right, _] = unsafe { &*core::ptr::addr_of!(TABLE) };
    let a = v128_xor(load(left, 0), load(right, 0));
    let b = v128_xor(load(left, LANES), load(right, LANES));
    !v128_any_true(v128_or(a, b))
}

#[no_mangle]
pub extern "C" fn verify_graph_delta_simd() -> bool {
    let evidence = unsafe { &*core::ptr::addr_of!(TABLE[0]) };
    i32x4_all_true(i32x4_eq(load(evidence, 0), i32x4_splat(1)))
}

#[no_mangle]
pub extern "C" fn evaluate_xacml_policy_simd(subject: u32, resource: u32, count: usize) -> bool {
    if count > VERTICES {
        return false;
    }
    let [subjects, resources, _] = unsafe { &*core::ptr::addr_of!(TABLE) };
    for i in (0..count).step_by(LANES) {
        let s = i32x4_eq(load(subjects, i), u32x4_splat(subject));
        let r = i32x4_eq(load(resources, i), u32x4_splat(resource));
        let valid = (1 << (count - i).min(LANES)) - 1;
        if i32x4_bitmask(v128_and(s, r)) & valid != 0 {
            return true;
        }
    }
    false
}

#[no_mangle]
pub extern "C" fn evaluate_completeness_simd(count: usize, required: u32) -> bool {
    if count == 0 || count > VERTICES {
        return false;
    }
    let [edges, facets, missing] = unsafe { &mut *core::ptr::addr_of_mut!(TABLE) };
    // Reflexive transitive closure. A lane holds the reachable vertex set
    // for one root. Propagate each pivot only to roots that reach it.
    for i in 0..count {
        edges[i] |= 1 << i;
    }
    for pivot in 0..count {
        let row = u32x4_splat(edges[pivot]);
        for i in (0..count).step_by(LANES) {
            let roots = load(edges, i);
            let hits = i32x4_eq(v128_and(roots, u32x4_splat(1 << pivot)), i32x4_splat(0));
            let more = v128_or(roots, v128_andnot(row, hits));
            unsafe { v128_store(edges.as_mut_ptr().add(i).cast(), more) };
        }
    }
    for i in (0..count).step_by(LANES) {
        let roots = load(edges, i);
        let mut absent = i32x4_splat(0);
        for (vertex, mask) in facets.iter().take(count).enumerate() {
            let off = i32x4_eq(v128_and(roots, u32x4_splat(1 << vertex)), i32x4_splat(0));
            absent = v128_or(absent, v128_andnot(u32x4_splat(required & !mask), off));
        }
        unsafe { v128_store(missing.as_mut_ptr().add(i).cast(), absent) };
    }
    true
}
