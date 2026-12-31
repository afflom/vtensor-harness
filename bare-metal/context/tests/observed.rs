// Compose the generated fold with actual history restoration. The index
// oracle supplies expected positions independently of History::observe.
// This fixture uses uniform rows, so the reference needs just one lane
// per head and can reconstruct each input directly from its ordinal.
use super::*;
use prism_products::ops::{exponential, sigmoid};

// Allocation instrumentation belongs only to this single-threaded test.
// Forward every operation unchanged, including zeroed allocations.
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering};
struct Count;
#[global_allocator]
static HEAP: Count = Count;
static CALLS: AtomicUsize = AtomicUsize::new(0);
static BYTES: AtomicUsize = AtomicUsize::new(0);
fn note(size: usize) {
    CALLS.fetch_add(1, Ordering::Relaxed);
    BYTES.fetch_add(size, Ordering::Relaxed);
}
// SAFETY: System receives the caller's original layout and pointers.
// The counter never allocates or inspects an allocation.
unsafe impl GlobalAlloc for Count {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        note(layout.size());
        unsafe { System.alloc(layout) }
    }
    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        note(layout.size());
        unsafe { System.alloc_zeroed(layout) }
    }
    unsafe fn dealloc(&self, p: *mut u8, layout: Layout) {
        unsafe { System.dealloc(p, layout) }
    }
    unsafe fn realloc(&self, p: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        note(size);
        unsafe { System.realloc(p, layout, size) }
    }
}
pub fn heap() -> (usize, usize) {
    (CALLS.load(Ordering::Relaxed), BYTES.load(Ordering::Relaxed))
}

pub fn replay(
    disk: &mut Archive,
    layer: usize,
    group: usize,
    history: &mut History,
    positions: impl Iterator<Item = usize>,
) {
    type Scan = Fold<ATTENTION_HEADS, ATTENTION_GROUPS>;
    let width = ATTENTION_D;
    let factor = law::scale(width as f64);
    let q: Vec<_> = (0..ATTENTION_HEADS).map(|h| h as f32 + 0.75).collect();
    let packed: V = q
        .iter()
        .flat_map(|&x| {
            [x, -x]
                .into_iter()
                .flat_map(|a| core::iter::repeat_n(a, width))
        })
        .collect();
    let input: V = Scan::inputs(&packed, width).flatten().copied().collect();
    let (calls, bytes) = heap();
    let mut fold = Scan::begin(width);
    let reads = disk.stats.reads;
    history.observe(disk, layer, group, false, |k, v| {
        fold.push(&input, k, v, factor);
    });
    assert_eq!(disk.stats.reads, reads);
    let output = fold.finish(&packed);
    let (end, after) = heap();
    assert_eq!(output.len(), ATTENTION_HEADS * width);
    assert_eq!(
        (end - calls, after - bytes),
        (1, output.len() * size_of::<f32>())
    );
    println!(
        "Selected scan requested {} allocation of {} bytes for {} outputs",
        end - calls,
        after - bytes,
        output.len()
    );
    let rows = positions.map(|i| f(i).to_f32()).collect::<V>();
    for (&x, row) in q.iter().zip(output.chunks_exact(width)) {
        let (mut pivot, mut mass, mut sum) = (f32::NEG_INFINITY, 0.0_f32, 0.0_f32);
        for &y in &rows {
            let mut dot = 0.0_f64;
            for _ in 0..width {
                dot += f64::from(x * y);
            }
            let score = dot as f32 * factor;
            let (a, b) = if mass == 0. {
                (0., 1.)
            } else if score > pivot {
                (exponential(pivot - score).unwrap(), 1.)
            } else {
                (1., exponential(score - pivot).unwrap())
            };
            sum = sum * a + (-y * b);
            mass = mass * a + b;
            pivot = score.max(pivot);
        }
        let expected = sum * (1. / mass) * sigmoid(-x).unwrap();
        assert!(row.iter().all(|v| v.to_bits() == expected.to_bits()));
    }
}
