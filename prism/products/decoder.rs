//! Ordered coefficient-space contraction. Activation operands are binary32.
//! The prepared Q8-activation profile has a different numerical contract.
#[allow(dead_code)]
mod weights {
    include!("rows.rs");

    pub fn dot(format: i32, bytes: &[u8], x: &[f32]) -> Option<f32> {
        let mut sum = 0.0_f32;
        match format {
            GGML_BF16 | BF16 => {
                for (b, &a) in bytes.as_chunks::<2>().0.iter().zip(x) {
                    let w = f32::from_bits(u32::from(u16::from_le_bytes(*b)) << 16);
                    sum += w * a;
                }
            }
            F32 => {
                for (b, &a) in bytes.as_chunks::<4>().0.iter().zip(x) {
                    sum += f32::from_le_bytes(*b) * a;
                }
            }
            Q8_0 => {
                for (b, inputs) in bytes.chunks_exact(Q8_BYTES).zip(x.chunks_exact(Q8_WIDTH)) {
                    let w = Q8::prepare(b)?;
                    for (q, a) in w.codes.iter().zip(inputs) {
                        sum += (w.scale * f32::from(*q)) * a;
                    }
                }
            }
            IQ3_S | IQ3_XXS => {
                let grid = if format == IQ3_S { Grid::Explicit } else { Grid::Indexed };
                for (b, inputs) in bytes.chunks_exact(grid.bytes()).zip(x.chunks_exact(LANES)) {
                    let w = Expert::prepare(grid, b)?;
                    let scale = grid.normalize(w.scale)?;
                    for (q, a) in w.coefficients.iter().zip(inputs) {
                        sum += (scale * f32::from(*q)) * a;
                    }
                }
            }
            _ => {
                let codec = encoding(format)?;
                for (b, inputs) in bytes.chunks_exact(codec.bytes()).zip(x.chunks_exact(LANES)) {
                    let w = Block::prepare(codec, b)?;
                    for (i, a) in inputs.iter().enumerate() {
                        // The SIMD128 coefficient store interleaves the two half-vectors.
                        #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
                        let j =
                            i / HALF_GROUP * HALF_GROUP + i % SUMS * 2 + (i % HALF_GROUP) / SUMS;
                        #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
                        let j = i;
                        let value = w.scale * f32::from(w.coefficients[j]);
                        let decoded = if let Some(m) = w.minimum {
                            value - m * f32::from(w.minima[i / HALF_GROUP])
                        } else {
                            value
                        };
                        sum += decoded * a;
                    }
                }
            }
        }
        sum.is_finite().then_some(sum)
    }
    // The wire tags are the ggml_type enumerators. BF16 is a safetensors tag.
    const BF16: i32 = -1;
    const F32: i32 = 0;
    const Q8_0: i32 = 8;
    const Q4_K: i32 = 12;
    const Q5_K: i32 = 13;
    const Q6_K: i32 = 14;
    const IQ3_XXS: i32 = 18;
    const IQ3_S: i32 = 21;
    const GGML_BF16: i32 = 30;
    fn encoding(tag: i32) -> Option<Encoding> {
        Some(match tag {
            Q4_K => Encoding::AffineFour,
            Q5_K => Encoding::AffineFive,
            Q6_K => Encoding::SignedSix,
            _ => return None,
        })
    }
    pub fn bytes(format: i32, width: usize) -> Option<usize> {
        let (n, b) = match format {
            GGML_BF16 | BF16 => (1, size_of::<u16>()),
            F32 => (1, size_of::<f32>()),
            Q8_0 => (Q8_WIDTH, Q8_BYTES),
            IQ3_XXS => (LANES, Grid::Indexed.bytes()),
            IQ3_S => (LANES, Grid::Explicit.bytes()),
            _ => (LANES, encoding(format)?.bytes()),
        };
        if width == 0 || !width.is_multiple_of(n) {
            return None;
        }
        (width / n).checked_mul(b)
    }
}

// Prism owns linear memory above __heap_base. There are no guest heap
// allocations. Validate the disjoint byte spans before forming any slice.
#[unsafe(no_mangle)]
pub extern "C" fn row_bytes(format: i32, width: usize) -> usize {
    weights::bytes(format, width).unwrap_or(0)
}
#[unsafe(no_mangle)]
pub extern "C" fn project(
    handle: usize, format: i32, width: usize, rows: usize, scratch: usize,
) -> usize {
    unsafe extern "C" {
        static __heap_base: u8;
    }
    let heap = core::ptr::addr_of!(__heap_base) as usize;
    let bound = (core::arch::wasm32::memory_size::<0>() as u64) << 16;
    let n = weights::bytes(format, width).unwrap();
    let len = n.checked_mul(rows).unwrap();
    let end = handle.checked_add(len).unwrap();
    let result = scratch.checked_add(width.checked_mul(size_of::<f32>()).unwrap()).unwrap();
    let tail = result.checked_add(rows.checked_mul(size_of::<f32>()).unwrap()).unwrap();
    assert!(rows > 0 && handle >= heap && scratch >= heap && scratch.is_multiple_of(align_of::<f32>()));
    assert!(end <= scratch || tail <= handle);
    assert!(end.max(tail) as u64 <= bound);
    assert!(len <= isize::MAX as usize && tail - scratch <= isize::MAX as usize);
    // SAFETY: the checked ranges are within the provider-owned memory,
    // aligned, nonempty and disjoint. No calls into the host during a dot.
    let (w, x, y) = unsafe {
        (std::slice::from_raw_parts(handle as *const u8, len),
         std::slice::from_raw_parts(scratch as *const f32, width),
         std::slice::from_raw_parts_mut(result as *mut f32, rows))
    };
    for (row, out) in w.chunks_exact(n).zip(y) {
        *out = weights::dot(format, row, x).expect("invalid coefficient or activation");
    }
    result
}
