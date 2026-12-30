#![no_std]
#![forbid(unsafe_code)]
mod rows {
    // Expose the pinned row program's own geometry and checked tables.
    include!("../.local/products/rows.rs");
    pub mod layout {
        use super::*;
        pub const VECTOR:usize = GRID;
        pub const GROUP_SIZE:usize = GROUP;
        pub const HALF_BYTES:usize = HALF;
        pub const NIB:usize=NIBBLE;
        pub const MASK:u8=LOW;
        pub const FACTOR_MASK:u8=SCALE_MASK;
        pub const FACTOR_BITS:usize=SCALE_BITS;
        pub const SCALE_BYTES:usize=FACTORS;
        pub const LOW_STORAGE:usize=LOW_BYTES;
        pub const HIGH_STORAGE:usize=HIGH_BYTES;
        pub const GRID_CODES:usize=CODES;
        pub const GRID_MASKS:usize=GROUP_MASKS;
        pub const SIGN_BITS:usize=SELECTOR;
        pub const BANK:usize=ENTRIES;
        #[inline(always)]
        pub fn scale(b:&[u8])->f32 {half(b).expect("nonfinite scale")}
        #[inline(always)]
        pub const fn sign(selector:usize)->u8{TABLES[SIGNS+selector]}
        #[inline(always)]
        pub const fn signed(code:usize,mask:usize)->[i8;GRID]{SIGNED[code][mask]}
        #[inline(always)]
        pub fn magnitude(code:usize)->[u8;GRID]{
            TABLES[..SIGNS].as_chunks::<GRID>().0[code]
        }
        pub const GRID_BYTES:usize=SIGNS;
    }
}
mod correction;
#[path="../.local/system/ops.rs"] pub mod ops;
#[path="../.local/system/provider.rs"] pub mod provider;
pub use rows::*;

#[path="../.local/system/dispatch.rs"] pub mod dispatch;
