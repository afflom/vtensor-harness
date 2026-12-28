#![allow(dead_code)]
#[path = "../prism/products/ops.rs"]
mod ops;
#[path = "../prism/products/scores.rs"]
mod scores;
mod capacity;

// All revocable host representations draw from the same live headroom.
#[no_mangle]
pub extern "C" fn prism_branch_grant(live: usize, grant: &mut usize) -> bool {
    match capacity::grant(live) {
        Ok(value) => { *grant = value; true }
        Err(_) => false,
    }
}
