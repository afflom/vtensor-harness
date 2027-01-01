// Count real allocator requests surrounding the same joined observation.
// One process, no other threads. Exclude creation of the fixture itself.
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
struct Meter;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static HIGH: AtomicUsize = AtomicUsize::new(0);
static CREATED: AtomicUsize = AtomicUsize::new(0);
#[global_allocator]
static ALLOCATOR: Meter = Meter;
unsafe impl GlobalAlloc for Meter {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let ptr = unsafe { System.alloc(layout) };
        if !ptr.is_null() {
            CREATED.fetch_add(1, Relaxed);
            let live = LIVE.fetch_add(layout.size(), Relaxed) + layout.size();
            HIGH.fetch_max(live, Relaxed);
        }
        ptr
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        LIVE.fetch_sub(layout.size(), Relaxed);
        unsafe { System.dealloc(ptr,layout) }
    }
}

fn main() {
    let widths: Vec<usize> = std::env::args().skip(1).map(|s| s.parse().unwrap()).collect();
    for users in widths {
        let n = u16::BITS as usize;
        let rows = n + users;
        let input: Vec<Key> = (0..users).map(|user|
            (0..n).map(|i| (user as u16).wrapping_sub(i as u16)).collect()).collect();
        let keys: Vec<_> = input.iter().map(Vec::as_slice).collect();
        let values: Vec<u16> = (0..n*rows).map(|i| !(i as u16)).collect();
        let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
        let weight = Weight { disk:0,off:0,stride:n*Observation::BYTES,rows,n,fmt:0 };
        let mut db = Store { receipt:Receipt::default(),bytes,boundaries:0,visits:0 };
        // Format accounting must already exist, or the result would include
        // the persistent map node after all numerical values were dropped.
        db.receipt.formats.insert(weight.fmt,Default::default());
        let through = db.bytes.len();
        let request = projection::Projection {db:&mut db,weight,through,consumers:users};
        READS.set(0);
        let before = LIVE.load(Relaxed);
        HIGH.store(before,Relaxed);
        CREATED.store(0,Relaxed);
        let result = std::hint::black_box(request.packed::<Observation>(&keys));
        let count = CREATED.load(Relaxed);
        let peak = HIGH.load(Relaxed)-before;
        let retained = LIVE.load(Relaxed)-before;
        assert_eq!(READS.get(),rows*n);
        assert_eq!(db.visits,1);
        assert_eq!(result.len(),users);
        for (column,key) in result.iter().zip(keys.iter().copied()) {
            assert_eq!(column.len(),rows);
            for (actual,row) in column.iter().zip(values.chunks_exact(n)) {
                let value = row.iter().zip(key).fold(0u16,|v,(w,x)|v.rotate_left(1)^w.wrapping_mul(*x));
                assert_eq!(actual.to_bits(),f32::from(!value).to_bits());
            }
        }
        drop(result);
        assert_eq!(LIVE.load(Relaxed),before);
        println!("{users} {rows} {count} {peak} {retained}");
    }
}
