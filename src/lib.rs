//! WASM32 + Native streaming bridge binding:
//! - `uor.wasm-host.abi.v3` slot-addressed ring imports (`uor_host`)
//! - `vTensor` Prism-generated buffer region & quantized matrix kernels (`vtensor_buffer_region`, `vtensor_matrix_q8`)
//! - `vRAM` Prism-generated coalesced read & bitset occupancy kernels (`vram_mixed_read`, `vram_read_window`, `vram_word`, `vram_empty_group`)

use vtensor_buffer_region::Adt0 as RegionDecision;

/// Fixed 256 MiB arena geometry matching `src/protocol/constants.mjs`.
pub const ARENA_BYTES: u64 = 256 * 1024 * 1024;
pub const RING_REGION_OFFSET: u64 = 64 * 1024 * 1024;
pub const SLOT_BYTES: u64 = 4 * 1024 * 1024;
pub const RING_SLOTS: u32 = 48;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "uor_host")]
extern "C" {
    pub fn kappa_probe(kappa_ptr: u32, kappa_len: u32) -> u32;
    pub fn ring_prefetch(kappa_ptr: u32, kappa_len: u32, byte_len: u32) -> u32;
    pub fn ring_wait(slot_id: u32) -> u32;
    pub fn ring_release(slot_id: u32);
}

/// Validate a ring slot slice inside the 256 MiB WASM32 arena using `vtensor_buffer_region::run`
/// (the exact Prism-proved bounds kernel used in `vTensor/crates/conformance/src/runner.rs`).
pub fn validate_ring_slot_region(slot_offset: u32, byte_len: u32) -> Result<usize, i32> {
    let decision = vtensor_buffer_region::run(
        RING_REGION_OFFSET,
        u64::from(RING_SLOTS) * SLOT_BYTES,
        u64::from(slot_offset),
        u64::from(byte_len),
        0,
        u64::from(byte_len),
    )
    .map_err(|_| -1)?;

    match decision {
        RegionDecision::C0 => Err(-2),
        RegionDecision::C1 => Err(-3),
        RegionDecision::C2 => Err(-4),
        RegionDecision::C3(rel_offset) => Ok((RING_REGION_OFFSET + rel_offset) as usize),
    }
}

/// Coalesced read window advisor directly delegating to `vram_read_window::run`.
#[no_mangle]
pub extern "C" fn uor_advise_read_window(
    remaining_pages: u32,
    frame_pages: u32,
    single: bool,
) -> u32 {
    vram_read_window::run(
        u64::from(remaining_pages),
        u64::from(frame_pages),
        single,
    ) as u32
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

/// Direct resident-slot 64-column signed projection over a validated `RingArena` slot.
/// Mirrors `afflom/vRAM` (`host/projection.c`) while enforcing `vtensor_buffer_region` bounds
/// and recording work units in `vtensor_matrix_q8::tick`.
#[no_mangle]
pub extern "C" fn vtensor_project_slot(offset: u32, byte_len: u32) -> i32 {
    let validated_addr = match validate_ring_slot_region(offset, byte_len) {
        Ok(addr) => addr,
        Err(code) => return code,
    };
    if byte_len == 0 {
        return 0;
    }

    // SAFETY: `validate_ring_slot_region` proved `[validated_addr, validated_addr + byte_len)`
    // lies strictly within the fixed RingArena linear-memory region.
    let view = unsafe { core::slice::from_raw_parts(validated_addr as *const u8, byte_len as usize) };
    let mut accum = [0i32; 64];
    let raw_stride = (byte_len as usize / 256) * 64;
    let stride = if raw_stride < 64 { 64 } else { raw_stride };

    let mut i = 0usize;
    let mut steps = 0u64;
    while i < view.len() {
        let limit = (view.len() - i).min(64);
        let mut c = 0usize;
        while c < limit {
            let v = i32::from(view[i + c]);
            if (c & 1) != 0 {
                accum[c] = accum[c].wrapping_sub(v);
            } else {
                accum[c] = accum[c].wrapping_add(v);
            }
            c += 1;
        }
        steps += 1;
        i += stride;
    }

    vtensor_matrix_q8::tick(steps);

    let mut checksum = 0i32;
    for val in accum {
        checksum = checksum.wrapping_add(val);
    }
    checksum
}

/// Return cumulative quantized-matrix work ticks tracked by `vtensor_matrix_q8`.
#[no_mangle]
pub extern "C" fn vtensor_work_units() -> u64 {
    vtensor_matrix_q8::work()
}
