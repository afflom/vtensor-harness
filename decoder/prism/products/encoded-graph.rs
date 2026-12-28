//! The packet is prepared once per activation codec. No provider object,
//! physical pointer or checkpoint name contributes to its numerical domain.
use verdant_tensor::linear;
#[allow(dead_code)]
mod rows;
use core::mem::size_of;
use rows::*;
// GGML storage identifiers shared with the decoder's wire declaration.
const F32: i32 = 0;
const Q8: i32 = 8;
const BF16: i32 = 30;
const Q4_K: i32 = 12;
const Q5_K: i32 = 13;
const Q6_K: i32 = 14;
const IQ3_XXS: i32 = 18;
const IQ3_S: i32 = 21;
const WORD: usize = size_of::<f32>();
type Group = linear::GroupedQ8Block;
const _: () = assert!(size_of::<Group>() == WORD + LANES + size_of::<[i16; PARTS]>());

enum Kind {
    Plain,
    Bfloat,
    Symmetric,
    Grouped(Encoding),
    Expert(Grid),
}
impl Kind {
    fn parse(tag: i32) -> Option<Self> {
        Some(match tag {
            F32 => Self::Plain,
            BF16 => Self::Bfloat,
            Q8 => Self::Symmetric,
            Q4_K => Self::Grouped(Encoding::AffineFour),
            Q5_K => Self::Grouped(Encoding::AffineFive),
            Q6_K => Self::Grouped(Encoding::SignedSix),
            IQ3_S => Self::Expert(Grid::Explicit),
            IQ3_XXS => Self::Expert(Grid::Indexed),
            _ => return None,
        })
    }
    fn sizes(&self, n: usize) -> Option<(usize, usize)> {
        let (unit, w, x) = match self {
            Self::Plain => (1, WORD, WORD),
            Self::Bfloat => (1, size_of::<u16>(), WORD),
            Self::Symmetric => (Q8_WIDTH, Q8_BYTES, Q8_BYTES),
            Self::Grouped(e) => (LANES, e.bytes(), size_of::<Group>()),
            Self::Expert(g) => (LANES, g.bytes(), size_of::<Group>()),
        };
        if n == 0 || !n.is_multiple_of(unit) {
            return None;
        }
        Some(((n / unit).checked_mul(w)?, (n / unit).checked_mul(x)?))
    }
    fn pack(&self, x: &[f32], dst: &mut [u8]) -> Option<()> {
        match self {
            Self::Plain | Self::Bfloat => {
                for (a, b) in x.iter().zip(dst.as_chunks_mut::<WORD>().0) {
                    let v = match self {
                        Self::Bfloat => {
                            let word = a.to_bits();
                            f32::from_bits(
                                word.wrapping_add(u16::MAX as u32 / 2 + ((word >> 16) & 1))
                                    & !u32::from(u16::MAX),
                            )
                        }
                        _ => *a,
                    };
                    if !v.is_finite() {
                        return None;
                    }
                    *b = v.to_le_bytes();
                }
            }
            Self::Symmetric => {
                for (a, b) in x
                    .as_chunks::<Q8_WIDTH>()
                    .0
                    .iter()
                    .zip(dst.as_chunks_mut::<Q8_BYTES>().0)
                {
                    let value = linear::encode_symmetric_q8_block(a).ok()?;
                    let (s, c) = b.split_at_mut(size_of::<u16>());
                    s.copy_from_slice(&value.scale.to_le_bytes());
                    c.copy_from_slice(&value.codes.map(|i| i as u8));
                }
            }
            _ => {
                for (a, b) in x
                    .as_chunks::<LANES>()
                    .0
                    .iter()
                    .zip(dst.chunks_exact_mut(size_of::<Group>()))
                {
                    let value = linear::encode_grouped_q8_block(a).ok()?;
                    // Group is repr(C), with no padding. The target is little-endian.
                    unsafe {
                        b.as_mut_ptr().cast::<Group>().write_unaligned(value);
                    }
                }
            }
        }
        Some(())
    }
    #[cfg(not(prism_direct))]
    fn dot(&self, w: &[u8], x: &[u8]) -> Option<f32> {
        let mut sum = 0f32;
        match self {
            Self::Plain | Self::Bfloat => {
                let width = if matches!(self, Self::Plain) {
                    WORD
                } else {
                    size_of::<u16>()
                };
                let mut wide = 0f64;
                for (a, b) in w.chunks_exact(width).zip(x.as_chunks::<WORD>().0) {
                    let v = if width == WORD {
                        f32::from_le_bytes(a.try_into().ok()?)
                    } else {
                        f32::from_bits(u32::from(u16::from_le_bytes(a.try_into().ok()?)) << 16)
                    };
                    wide += f64::from(v * f32::from_le_bytes(*b));
                }
                sum = wide as f32;
            }
            Self::Symmetric => {
                for (a, b) in w.chunks_exact(Q8_BYTES).zip(x.chunks_exact(Q8_BYTES)) {
                    let (s, c) = b.split_at(size_of::<u16>());
                    let codes: &[u8; Q8_WIDTH] = c.try_into().ok()?;
                    sum += rows::Q8::prepare(a)?.term(
                        u16::from_le_bytes(s.try_into().ok()?),
                        &codes.map(|i| i as i8),
                    )?;
                }
            }
            Self::Grouped(e) => {
                let mut acc = Accumulator::default();
                for (a, b) in w
                    .chunks_exact(e.bytes())
                    .zip(x.chunks_exact(size_of::<Group>()))
                {
                    let v = unsafe { b.as_ptr().cast::<Group>().read_unaligned() };
                    acc.apply(&Block::prepare(*e, a)?, v.scale, &v.codes, &v.sums);
                }
                return acc.finish();
            }
            Self::Expert(grid) => {
                for (a, b) in w
                    .chunks_exact(grid.bytes())
                    .zip(x.chunks_exact(size_of::<Group>()))
                {
                    let v = unsafe { b.as_ptr().cast::<Group>().read_unaligned() };
                    sum += Expert::prepare(*grid, a)?.term(v.scale, &v.codes);
                }
                return grid.normalize(sum);
            }
        }
        sum.is_finite().then_some(sum)
    }
}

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
fn span(ptr: usize, size: usize) -> core::ops::Range<usize> {
    unsafe extern "C" {
        static __heap_base: u8;
    }
    let end = ptr.checked_add(size).unwrap();
    assert!(
        ptr >= core::ptr::addr_of!(__heap_base) as usize && size > 0 && size <= isize::MAX as usize
    );
    assert!(end as u64 <= (core::arch::wasm32::memory_size::<0>() as u64) << 16);
    ptr..end
}
#[no_mangle]
pub extern "C" fn row_bytes(tag: i32, n: usize) -> usize {
    Kind::parse(tag).and_then(|k| k.sizes(n)).map_or(0, |s| s.0)
}
#[no_mangle]
pub extern "C" fn input_bytes(tag: i32, n: usize) -> usize {
    Kind::parse(tag).and_then(|k| k.sizes(n)).map_or(0, |s| s.1)
}
#[no_mangle]
pub extern "C" fn codec(tag: i32) -> i32 {
    match Kind::parse(tag).unwrap() {
        Kind::Plain => F32,
        Kind::Bfloat => BF16,
        Kind::Symmetric => Q8,
        Kind::Grouped(_) | Kind::Expert(_) => Q4_K,
    }
}
#[no_mangle]
pub extern "C" fn encode(tag: i32, n: usize, at: usize) {
    let kind = Kind::parse(tag).unwrap();
    let bytes = kind.sizes(n).unwrap().1;
    let start = span(at, n.checked_mul(WORD).unwrap()).end;
    span(start, bytes);
    assert!(at.is_multiple_of(WORD));
    unsafe {
        kind.pack(
            core::slice::from_raw_parts(at as *const f32, n),
            core::slice::from_raw_parts_mut(start as *mut u8, bytes),
        )
        .unwrap();
    }
}
#[no_mangle]
pub extern "C" fn project(tag: i32, n: usize, at: usize, count: usize, scratch: usize) -> usize {
    let kind = Kind::parse(tag).unwrap();
    let (stride, bytes) = kind.sizes(n).unwrap();
    let w = span(at, stride.checked_mul(count).unwrap());
    let result = span(scratch, n.checked_mul(WORD).unwrap());
    let packet = span(result.end, bytes);
    let out = span(
        packet.end.next_multiple_of(WORD),
        count.checked_mul(WORD).unwrap(),
    );
    assert!(w.end <= scratch || out.end <= w.start);
    unsafe {
        let packed = core::slice::from_raw_parts(packet.start as *const u8, packet.len());
        let data = core::slice::from_raw_parts(w.start as *const u8, w.len());
        let output = core::slice::from_raw_parts_mut(out.start as *mut f32, count);
        for (a, b) in data.chunks_exact(stride).zip(output) {
            *b = kind.dot(a, packed).unwrap();
        }
    }
    out.start
}

#[cfg(prism_direct)]
impl Kind {
    #[inline(always)]
    fn dot(&self, w: &[u8], x: &[u8]) -> Option<f32> {
        self.reduce::<false>(w,x)
    }
    #[inline(always)]
    fn reduce<const ORDERED:bool>(&self, w: &[u8], x: &[u8]) -> Option<f32> {
        use rows::direct::*;
        macro_rules! apply {
            ($packet:ident, $ordered:ident) => {
                if ORDERED { $ordered(w,x) } else { $packet(w,x) }
            };
        }
        match self {
            Self::Plain => apply!(plain,ordered_plain),
            Self::Bfloat => apply!(bfloat,ordered_bfloat),
            Self::Symmetric => apply!(symmetric,ordered_symmetric),
            Self::Grouped(Encoding::AffineFour) => apply!(affine_four,ordered_affine_four),
            Self::Grouped(Encoding::AffineFive) => apply!(affine_five,ordered_affine_five),
            Self::Grouped(Encoding::SignedSix) => apply!(signed_six,ordered_signed_six),
            Self::Expert(Grid::Explicit) => apply!(explicit,ordered_explicit),
            Self::Expert(Grid::Indexed) => apply!(indexed,ordered_indexed),
        }
    }
}

// One immutable row view supports both domains. The ordered operation
// borrows binary32 input directly, with no activation packet or scratch copy.
#[cfg(prism_direct)]
#[no_mangle]
pub extern "C" fn project_ordered(tag: i32, n: usize, at: usize, count: usize, scratch: usize) -> usize {
    let kind = Kind::parse(tag).unwrap();
    let (stride, _) = kind.sizes(n).unwrap();
    let w = span(at, stride.checked_mul(count).unwrap());
    let input = span(scratch, n.checked_mul(WORD).unwrap());
    let out = span(input.end, count.checked_mul(WORD).unwrap());
    assert!(scratch.is_multiple_of(WORD) && (w.end <= scratch || out.end <= w.start));
    // SAFETY: span rejects null, empty, oversized and out-of-bounds
    // slices. Only out is mutable. The guest cannot yield during a row.
    unsafe {
        let x = core::slice::from_raw_parts(input.start as *const u8, input.len());
        let data = core::slice::from_raw_parts(w.start as *const u8, w.len());
        let output = core::slice::from_raw_parts_mut(out.start as *mut f32, count);
        for (row, y) in data.chunks_exact(stride).zip(output) {
            *y = kind.reduce::<true>(row, x).unwrap();
        }
    }
    out.start
}

// Split operands and result storage have independent lifetimes. The
// provider supplies every extent. No allocation takes place in the guest.
#[cfg(prism_direct)]
fn disjoint(a: &core::ops::Range<usize>, b: &core::ops::Range<usize>) -> bool {
    a.end <= b.start || b.end <= a.start
}

#[cfg(prism_direct)]
#[no_mangle]
pub extern "C" fn encode_into(tag: i32, n: usize, at: usize, packet: usize) {
    let kind = Kind::parse(tag).unwrap();
    let source = span(at, n.checked_mul(WORD).unwrap());
    let target = span(packet, kind.sizes(n).unwrap().1);
    assert!(at.is_multiple_of(WORD) && disjoint(&source, &target));
    // SAFETY: both spans are in bounds and disjoint. Only source needs
    // alignment. The byte encoder explicitly supports unaligned packets.
    unsafe {
        kind.pack(
            core::slice::from_raw_parts(at as *const f32, n),
            core::slice::from_raw_parts_mut(packet as *mut u8, target.len()),
        ).unwrap();
    }
}

#[cfg(prism_direct)]
fn into<const ORDERED: bool>(tag: i32, n: usize, at: usize, count: usize, input: usize, out: usize) {
    let kind = Kind::parse(tag).unwrap();
    let (stride, bytes) = kind.sizes(n).unwrap();
    let w = span(at, stride.checked_mul(count).unwrap());
    let x = span(input, if ORDERED { n.checked_mul(WORD).unwrap() } else { bytes });
    let y = span(out, count.checked_mul(WORD).unwrap());
    assert!(out.is_multiple_of(WORD) && disjoint(&w, &y) && disjoint(&x, &y));
    // SAFETY: immutable encoded inputs can alias each other. Neither
    // overlaps the aligned mutable output, and all spans are checked.
    unsafe {
        let activation = core::slice::from_raw_parts(input as *const u8, x.len());
        let weights = core::slice::from_raw_parts(at as *const u8, w.len());
        let output = core::slice::from_raw_parts_mut(out as *mut f32, count);
        for (row, y) in weights.chunks_exact(stride).zip(output) {
            *y = kind.reduce::<ORDERED>(row, activation).unwrap();
        }
    }
}

#[cfg(prism_direct)]
#[no_mangle]
pub extern "C" fn project_into(tag: i32, n: usize, at: usize, count: usize, packet: usize, out: usize) {
    into::<false>(tag, n, at, count, packet, out);
}

#[cfg(prism_direct)]
#[no_mangle]
pub extern "C" fn project_ordered_into(tag: i32, n: usize, at: usize, count: usize, x: usize, out: usize) {
    into::<true>(tag, n, at, count, x, out);
}
