//! WASM32 + Native streaming bridge binding:
//! - `uor.wasm-host.abi.v3` host-managed ring via imported linear memory
//! - `vTensor` Prism-generated buffer region & quantized matrix kernels (`vtensor_buffer_region`, `vtensor_matrix_q8`)
//! - `vRAM` Prism-generated coalesced read & bitset occupancy kernels (`vram_mixed_read`, `vram_read_window`, `vram_word`, `vram_empty_group`)

use vtensor_buffer_region::Adt0 as RegionDecision;

// The host owns the memory and supplies the actual arena dimensions. Never
// dereference arbitrary host addresses in a native process.
#[cfg(target_arch = "wasm32")]
extern "C" {
    static __heap_base: u8;
}

#[no_mangle]
pub extern "C" fn vtensor_slot_address(
    base: u32,
    slot_bytes: u32,
    slots: u32,
    slot: u32,
    offset: u32,
    len: u32,
) -> u32 {
    if base == 0 || slot_bytes == 0 || slot >= slots {
        return 0;
    }
    let capacity = u64::from(slots) * u64::from(slot_bytes);
    let end = u64::from(base) + capacity;
    if end > u64::from(u32::MAX) {
        return 0;
    }
    #[cfg(target_arch = "wasm32")]
    if base < core::ptr::addr_of!(__heap_base) as u32
        || end > (core::arch::wasm32::memory_size(0) as u64) * 65536
    {
        return 0;
    }
    let start = u64::from(base) + u64::from(slot) * u64::from(slot_bytes);
    match vtensor_buffer_region::run(
        base.into(),
        capacity,
        start,
        slot_bytes.into(),
        offset.into(),
        len.into(),
    ) {
        Ok(RegionDecision::C3(relative)) => (u64::from(base) + relative) as u32,
        _ => 0,
    }
}

/// Coalesced read window advisor directly delegating to `vram_read_window::run`.
#[no_mangle]
pub extern "C" fn uor_advise_read_window(
    remaining_pages: u32,
    frame_pages: u32,
    single: bool,
) -> u32 {
    vram_read_window::run(u64::from(remaining_pages), u64::from(frame_pages), single) as u32
}

/// Extent-bounded mixed-read coalescing step directly delegating to `vram_mixed_read::run`.
#[no_mangle]
pub extern "C" fn uor_mixed_read_step(
    slot_is_none: bool,
    within_limit: bool,
    last_source: u32,
    distance: u32,
) -> u32 {
    vram_mixed_read::run(
        slot_is_none,
        within_limit,
        u64::from(last_source),
        u64::from(distance),
    ) as u32
}

/// Update 64-slot ring occupancy bitmask using `vram_word::run` and `vram_empty_group::run`.
#[no_mangle]
pub extern "C" fn uor_ring_occupancy_set(occupied: u64, slot_id: u32, claim: bool) -> u64 {
    let bit = 1u64 << (slot_id % 64);
    if claim {
        vram_word::run(occupied, u64::MAX, bit)
    } else {
        vram_word::run(occupied, 0, bit)
    }
}

#[no_mangle]
pub extern "C" fn uor_ring_is_empty(occupied: u64) -> bool {
    vram_empty_group::run(occupied)
}

// Sampling law shared by the pre-admission quote and the actual projection.
const COLUMNS: usize = 64;
fn projection_stride(length: usize) -> usize {
    (length / 256).max(1) * COLUMNS
}

#[no_mangle]
pub extern "C" fn vtensor_projection_work(byte_len: u32) -> u32 {
    let length = byte_len as usize;
    length.div_ceil(projection_stride(length)) as u32
}

/// Direct resident-slot 64-column signed projection over a validated `RingArena` slot.
/// Mirrors `afflom/vRAM` (`host/projection.c`) while enforcing `vtensor_buffer_region` bounds
/// and recording work units in `vtensor_matrix_q8::tick`.
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn vtensor_project_slot(
    base: u32,
    slot_bytes: u32,
    slots: u32,
    slot: u32,
    byte_len: u32,
) -> i32 {
    let addr = vtensor_slot_address(base, slot_bytes, slots, slot, 0, byte_len);
    if addr == 0 || byte_len == 0 {
        return 0;
    }
    // SAFETY: vTensor validated the slot, the backing memory and the reserved
    // Rust region above. The host pins this slot for the synchronous call.
    let view = unsafe { core::slice::from_raw_parts(addr as *const u8, byte_len as usize) };
    use core::arch::wasm32::*;
    let signs = i16x8(1, -1, 1, -1, 1, -1, 1, -1);
    let mut accum = i32x4_splat(0);
    // Retain vRAM's sampling law. Each pair contributes even minus odd.
    let stride = projection_stride(view.len());
    let mut steps = 0;
    for window in view.chunks(stride) {
        let row = &window[..window.len().min(COLUMNS)];
        for block in row.chunks(core::mem::size_of::<v128>()) {
            // No load may cross the pinned extent, even on the final row.
            let mut tail = [0u8; core::mem::size_of::<v128>()];
            let bytes = if block.len() == tail.len() {
                block
            } else {
                tail[..block.len()].copy_from_slice(block);
                &tail
            };
            // SAFETY: both branches supply one complete, possibly unaligned vector.
            let v = unsafe { v128_load(bytes.as_ptr().cast()) };
            let lo = i32x4_dot_i16x8(i16x8_extend_low_u8x16(v), signs);
            let hi = i32x4_dot_i16x8(i16x8_extend_high_u8x16(v), signs);
            accum = i32x4_add(accum, i32x4_add(lo, hi));
        }
        steps += 1;
    }
    vtensor_matrix_q8::tick(steps);
    let pairs = i32x4_add(accum, i32x4_shuffle::<2, 3, 0, 1>(accum, accum));
    i32x4_extract_lane::<0>(pairs).wrapping_add(i32x4_extract_lane::<1>(pairs))
}

/// Return cumulative quantized-matrix work ticks tracked by `vtensor_matrix_q8`.
#[no_mangle]
pub extern "C" fn vtensor_work_units() -> u64 {
    vtensor_matrix_q8::work()
}
