// An independent occupancy oracle. It never decodes a free-list record.
use physical::Partition;
use std::mem::size_of;
const UNIT: usize = 2 * size_of::<usize>();
const CELLS: usize = u8::BITS as usize;

#[repr(align(256))]
struct Backing([u8; UNIT * (CELLS + 1)]);

unsafe fn unchanged(base: usize, mask: usize) {
    for cell in 0..CELLS {
        if mask & (1 << cell) != 0 {
            let ptr = (base + cell * UNIT) as *const u8;
            assert!(std::slice::from_raw_parts(ptr, UNIT)
                .iter()
                .all(|b| *b == cell as u8));
        }
    }
}

#[test]
fn every_occupancy_and_alignment() {
    let mut backing = Backing([0; UNIT * (CELLS + 1)]);
    let origin = backing.0.as_mut_ptr() as usize;
    let mut queries = 0;
    for offset in [0, 1] {
        let base = origin + offset * UNIT;
        let end = base + CELLS * UNIT;
        for mask in 0usize..1 << CELLS {
            let mut pool = Partition::open(origin + offset, end);
            unsafe {
                for i in 0..CELLS {
                    let addr = pool.acquire(1, UNIT).unwrap();
                    assert_eq!(addr, base + i * UNIT);
                    (addr as *mut u8).write_bytes(i as u8, UNIT);
                }
                // Free alternate cells first so both-sided joins occur.
                for phase in 0..2 {
                    for i in (phase..CELLS).step_by(2) {
                        if mask & (1 << i) == 0 {
                            pool.retire(base + i * UNIT, UNIT)
                        }
                    }
                }
                let actual = mask.count_ones() as usize * UNIT;
                let live_end = base + (usize::BITS - mask.leading_zeros()) as usize * UNIT;
                for size in 1..=CELLS * UNIT + 1 {
                    let cells = (size - 1) / UNIT + 1;
                    for bit in 0..=(CELLS * UNIT).ilog2() + 1 {
                        let align = 1usize << bit;
                        let expect = (0..CELLS)
                            .find(|&i| {
                                i + cells <= CELLS
                                    && (base + i * UNIT) % align == 0
                                    && (i..i + cells).all(|k| mask & (1 << k) == 0)
                            })
                            .map(|i| base + i * UNIT);
                        let grant = pool.acquire(align, size);
                        assert_eq!(grant, expect);
                        if let Some(addr) = grant {
                            assert_eq!(pool.metrics()[0], actual + size);
                            assert_eq!(pool.metrics()[1], actual + cells * UNIT);
                            (addr as *mut u8).write_bytes(255, size);
                            unchanged(base, mask);
                            pool.retire(addr, size);
                        }
                        assert_eq!(pool.metrics()[..2], [actual, actual]);
                        assert_eq!(pool.frontier, live_end);
                        assert_eq!(pool.published, live_end);
                        unchanged(base, mask);
                        queries += 1;
                    }
                }
            }
        }
    }
    println!("Matched {queries} aligned interval queries including refusal and regrant");
}

#[test]
fn release_only_after_revocation() {
    let mut backing = Backing([0; UNIT * (CELLS + 1)]);
    let base = backing.0.as_mut_ptr() as usize;
    let end = base + CELLS * UNIT;
    for shift in 0..=(CELLS * UNIT).ilog2() {
        let page = 1 << shift;
        let mut pool = Partition::open(base, end);
        pool.track(page);
        for size in 1..=CELLS * UNIT {
            unsafe {
                let start = pool.acquire(1, size).unwrap();
                let old = physical::capacity(page, pool.published, end);
                pool.retire(start, size);
                assert_eq!(old, physical::capacity(page, pool.published, end));
                assert_eq!(pool.pending(), (end - base) / page - old);
                pool.settle();
                assert_eq!(
                    physical::capacity(page, pool.published, end),
                    (end - base) / page
                );
                assert_eq!(pool.pending(), 0);
            }
        }
    }
}

#[test]
fn checked_overflow_and_partial_pages() {
    let max = usize::MAX;
    assert_eq!(physical::charge(max), None);
    let mut pool = Partition::open(max - (UNIT - 1), max);
    unsafe {
        assert_eq!(pool.acquire(UNIT * 2, 1), None);
        assert_eq!(pool.acquire(1, UNIT), None);
        assert_eq!(pool.acquire(1, max), None);
    }
    assert_eq!(pool.metrics()[..2], [0, 0]);
    for page in [1, 2, 8, 16, 64] {
        for low in 0..=65 {
            for high in low..=65 {
                let starts: Vec<_> = (low..high)
                    .filter(|a| a % page == 0 && a + page <= high)
                    .collect();
                assert_eq!(physical::capacity(page, low, high), starts.len());
                for slot in 0..starts.len() {
                    for count in 1..=slot + 1 {
                        assert_eq!(
                            physical::lease(page, low, high, slot, count),
                            (starts[starts.len() - 1 - slot], count * page)
                        );
                    }
                }
            }
        }
    }
}
