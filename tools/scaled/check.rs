// Both codecs use the release decoder. The two SIMD variants see the same
// byte slice, activation, scale and sequence of binary32 additions.
#![allow(dead_code)]
include!("rows.rs");
include!("fields.rs");
mod original;
mod packed;
mod scaled;

fn compare<const HIGH: bool>(raw: &[u8], x: &[i8; LANES], scale: f32) {
    let grid = if HIGH { Grid::Explicit } else { Grid::Indexed };
    let (mut a, mut b) = (0f32, 0f32);
    for data in raw.chunks(grid.bytes()) {
        match (
            original::Compact::read::<HIGH>(data),
            scaled::Compact::read::<HIGH>(data),
        ) {
            (Some(before), Some(after)) => {
                let left = before.term(scale, x);
                let right = after.term(scale, x);
                assert_eq!(left.to_bits(), right.to_bits());
                a += left;
                b += right;
                assert_eq!(
                    grid.normalize(a).map(f32::to_bits),
                    grid.normalize(b).map(f32::to_bits)
                );
            }
            (None, None) => (),
            _ => panic!(),
        }
    }
}

#[no_mangle]
pub fn verify() -> usize {
    let mut checked = 0;
    for byte in u8::MIN..=u8::MAX {
        let mut raw: [u8; LANES] = core::array::from_fn(|j| byte.wrapping_add(j as u8));
        let x = raw.map(|v| v as i8);
        let scale = f32::from(byte) / LANES as f32;
        compare::<true>(&raw, &x, scale);
        compare::<false>(&raw, &x, scale);
        raw.fill(byte);
        compare::<true>(&raw, &x, -scale);
        compare::<false>(&raw, &x, -scale);
        checked += 2;
        for i in 0..LANES {
            let mut one = [0; LANES];
            one[i] = byte as i8;
            raw[i] = byte.wrapping_sub(i as u8);
            raw[..HALF].copy_from_slice(&0x3c00u16.to_le_bytes());
            compare::<true>(&raw, &one, 1.);
            compare::<false>(&raw, &one, 1.);
            checked += 1;
        }
    }
    checked
}

// Rust's typed temporary size is distinct from resident linear memory.
// LLVM may keep any portion in registers.
#[no_mangle]
pub fn original_bytes() -> usize {
    size_of::<original::Compact>()
}
#[no_mangle]
pub fn scaled_bytes() -> usize {
    size_of::<scaled::Compact>()
}
