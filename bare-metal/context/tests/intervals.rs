// An independent occupancy oracle. It never decodes a free-list record.
use physical::Partition;
use std::mem::size_of;
const UNIT: usize = 4 * size_of::<usize>();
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

// Read bytes independently of the generated projection. Require exactly
// one record per maximal interior gap, with no edges into live storage.
fn inspect(pool: &Partition, bytes: &[u8], occupied: &[bool]) {
    let base = bytes.as_ptr() as usize;
    let mut gaps = std::collections::BTreeMap::new();
    let last = occupied.iter().rposition(|b| *b).map_or(0, |n| n + 1);
    assert_eq!(pool.frontier, base + last * UNIT);
    let mut i = 0;
    while i < last {
        if occupied[i] {
            i += 1;
            continue;
        }
        let begin = i;
        while !occupied[i] {
            i += 1;
        }
        gaps.insert(base + begin * UNIT, base + i * UNIT);
    }
    fn walk(
        node: usize,
        min: usize,
        max: usize,
        bytes: &[u8],
        gaps: &mut std::collections::BTreeMap<usize, usize>,
    ) -> (usize, usize) {
        if node == 0 {
            return (0, 0);
        }
        let end = gaps.remove(&node).expect("cycle or non-gap");
        assert!(min <= node && node < end && end <= max);
        let fields = ORDER.map(|n| {
            let offset = node - bytes.as_ptr() as usize + n * size_of::<usize>();
            usize::from_ne_bytes(
                bytes[offset..offset + size_of::<usize>()]
                    .try_into()
                    .unwrap(),
            )
        });
        let [high, l, r, largest] = fields;
        let (hl, ml) = walk(l, min, node, bytes, gaps);
        let (hr, mr) = walk(r, end, max, bytes, gaps);
        assert!(hl.abs_diff(hr) <= 1);
        let height = 1 + hl.max(hr);
        let width = (end - node).max(ml).max(mr);
        assert_eq!(high / UNIT, end / UNIT);
        assert_eq!(largest / UNIT, width / UNIT);
        assert_eq!(high % UNIT + (largest % UNIT) * UNIT, height);
        (height, width)
    }
    walk(pool.head, base, pool.frontier, bytes, &mut gaps);
    assert!(gaps.is_empty());
}

#[test]
fn independently_reconstruct_fragmented_domain() {
    const COUNT: usize = 257;
    #[repr(align(256))]
    struct Domain([u8; COUNT * UNIT]);
    // Ascending, descending and coprime permutations with distinct
    // insertion/deletion orders, interleaved with aligned splits.
    for stride in [1, COUNT - 1, 2, COUNT - 2, 73, COUNT - 73] {
        let mut backing = Domain([0; COUNT * UNIT]);
        let start = backing.0.as_mut_ptr() as usize;
        let mut pool = Partition::open(start, start + backing.0.len());
        let mut used = [false; COUNT];
        for i in 0..COUNT {
            assert_eq!(unsafe { pool.acquire(1, UNIT) }, Some(start + i * UNIT));
            used[i] = true;
        }
        for step in 0..COUNT {
            let i = (step * stride) % COUNT;
            let addr = start + i * UNIT;
            unsafe { pool.retire(addr, UNIT) };
            used[i] = false;
            inspect(&pool, &backing.0, &used);
            let len = 1 + step % CELLS;
            let align = UNIT << (step % CELLS);
            let expect = used
                .windows(len)
                .enumerate()
                .find(|(begin, w)| (start + begin * UNIT) % align == 0 && !w.iter().any(|v| *v))
                .map(|(n, _)| n);
            let grant = unsafe { pool.acquire(align, len * UNIT) };
            assert_eq!(grant, expect.map(|n| start + n * UNIT));
            if let Some(begin) = expect {
                used[begin..begin + len].fill(true);
                inspect(&pool, &backing.0, &used);
                unsafe { pool.retire(grant.unwrap(), len * UNIT) };
                used[begin..begin + len].fill(false);
                inspect(&pool, &backing.0, &used);
            }
        }
        assert_eq!(pool.metrics()[..2], [0, 0]);
    }
}
