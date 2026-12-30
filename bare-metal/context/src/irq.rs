// Arm GICv3 on the QEMU virt board. Keep IRQ exceptions masked and
// acknowledge synchronously after WFI. Pending signals survive a race
// between checking a mailbox and sleeping. No interrupt uses the heap.
use core::{
    ptr::{read_volatile, write_volatile},
    sync::atomic::{AtomicPtr, AtomicUsize, Ordering::*},
};

use super::platform::{self, DOORBELL, SGI_FRAME, TYPER};
fn get(addr: usize) -> u32 {
    unsafe { read_volatile(addr as *const u32) }
}
fn put(addr: usize, x: u32) {
    unsafe { write_volatile(addr as *mut u32, x) }
}
fn word(bytes: &[u8]) -> usize {
    usize::from_le_bytes(bytes[..8].try_into().unwrap())
}
// The immutable device map is already the complete physical binding.
// Only the subset granted to the board has independent mutable state.
const PORT: usize = 3 * size_of::<usize>();
struct Map {
    active: AtomicPtr<AtomicUsize>,
    lines: usize,
    dist: usize,
    regions: &'static [u8],
    ports: &'static [[u8; PORT]],
}
static MAP: AtomicPtr<Map> = AtomicPtr::new(core::ptr::null_mut());
fn map() -> &'static Map {
    let p = MAP.load(Acquire);
    assert!(!p.is_null());
    unsafe { &*p }
}
pub fn init(data: &'static [u8]) {
    let dist = word(data);
    let (regions, ports) = data[16..].split_at(word(&data[8..]).checked_mul(16).unwrap());
    let (ports, tail) = ports.as_chunks::<PORT>();
    assert!(tail.is_empty() && !regions.is_empty());
    let lines = platform::line_count(get(dist + platform::DIST_TYPE));
    let mut lower = platform::PRIVATE as usize;
    for port in ports {
        let line = word(&port[8..]);
        assert!(lower <= line && line < lines, "invalid interrupt domain");
        lower = line + 1;
    }
    let config = alloc::boxed::Box::into_raw(alloc::boxed::Box::new(Map {
        active: AtomicPtr::new(core::ptr::null_mut()),
        lines,
        dist,
        regions,
        ports,
    }));
    assert!(MAP.swap(config, AcqRel).is_null());
    unsafe { platform::prism_distribute(dist) };
    cpu(redistributor(0));
}
pub fn redistributor(affinity: usize) -> usize {
    let id = (affinity & 0xff_ffff) | ((affinity >> 32) << 24);
    for pair in map().regions.chunks_exact(16) {
        let mut base = word(pair);
        let limit = base + word(&pair[8..]);
        while base + 2 * SGI_FRAME <= limit {
            let ty = unsafe { read_volatile((base + TYPER) as *const u64) };
            let (found, last, bytes) = platform::redistributor_region(ty);
            assert!(bytes <= limit - base);
            if found == id {
                return base;
            }
            if last {
                break;
            }
            base += bytes;
        }
    }
    panic!("missing GIC redistributor")
}
pub fn cpu(base: usize) {
    unsafe { platform::prism_listen(base) }
}
pub fn notify(base: usize) {
    unsafe { platform::prism_signal(base) }
}
fn decode(p: &[u8; PORT]) -> (usize, u32, usize) {
    (word(p), word(&p[8..]).try_into().unwrap(), word(&p[16..]))
}
#[allow(dead_code)]
pub fn ports() -> impl Iterator<Item = (usize, u32, usize)> {
    map().ports.iter().map(decode)
}
fn lookup(line: u32) -> (usize, usize, usize) {
    let ports = map().ports;
    let rank = ports
        .binary_search_by_key(&(line as usize), |p| word(&p[8..]))
        .expect("undiscovered interrupt");
    let (address, _, trigger) = decode(&ports[rank]);
    (rank, address, trigger)
}
const BITS: usize = usize::BITS as usize;
fn words() -> usize {
    map().ports.len().div_ceil(BITS)
}
pub fn footprint() -> (usize, usize, usize) {
    let m = map();
    let n = if m.active.load(Acquire).is_null() {
        0
    } else {
        words()
    };
    (m.lines, m.ports.len(), n * size_of::<AtomicUsize>())
}
fn slot(rank: usize) -> (&'static AtomicUsize, usize) {
    let p = map().active.load(Acquire);
    assert!(
        !p.is_null() && rank < map().ports.len(),
        "unowned interrupt"
    );
    // Board lifetime. Each discovered ordinal has one disjoint bit.
    (unsafe { &*p.add(rank / BITS) }, 1 << (rank % BITS))
}
fn reserve(rank: usize) {
    // Only the primary can publish routes. Allocate once on first grant,
    // never in a claim path. Late notifications live until board shutdown.
    let base = &map().active;
    if base.load(Acquire).is_null() {
        let data: alloc::boxed::Box<[AtomicUsize]> =
            (0..words()).map(|_| AtomicUsize::new(0)).collect();
        base.store(alloc::boxed::Box::leak(data).as_mut_ptr(), Release);
    }
    let (word, mask) = slot(rank);
    assert_eq!(
        word.fetch_or(mask, AcqRel) & mask,
        0,
        "duplicate interrupt owner"
    );
}
fn active(rank: usize) -> bool {
    let (word, mask) = slot(rank);
    word.load(Acquire) & mask != 0
}
fn arm(id: u32, trigger: usize) {
    platform::route_line(
        map().dist,
        id as usize,
        trigger,
        get,
        put,
        |addr, v| unsafe {
            write_volatile(addr as *mut u64, v);
        },
    );
}

platform::interrupt_domain!();
#[allow(unused_imports)]
pub use domain::{observe, park, route, wait, worker, Grant};
