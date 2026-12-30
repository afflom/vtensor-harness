// Arm GICv3 on the QEMU virt board. Keep IRQ exceptions masked and
// acknowledge synchronously after WFI. Pending signals survive a race
// between checking a mailbox and sleeping. No interrupt uses the heap.
use core::{
    ptr::{read_volatile, write_volatile},
    sync::atomic::{AtomicPtr, Ordering::*},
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
// Registration belongs to the board lifetime. A late completion can
// only be acknowledged by the device that owns this interrupt.
struct Source {
    address: usize,
    acknowledge: fn(usize),
}
struct Map {
    sources: alloc::boxed::Box<[AtomicPtr<Source>]>,
    dist: usize,
    regions: &'static [u8],
    ports: &'static [u8],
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
    assert!(ports.len() % 24 == 0 && !regions.is_empty());
    let interrupts = platform::line_count(get(dist + platform::DIST_TYPE));
    let config = alloc::boxed::Box::into_raw(alloc::boxed::Box::new(Map {
        sources: (0..interrupts)
            .map(|_| AtomicPtr::new(core::ptr::null_mut()))
            .collect(),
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
// Acknowledge a real interrupt. WFI can also return spuriously.
pub fn wait<T>(id: u32, ack: impl FnOnce() -> T) -> T {
    loop {
        let pending = unsafe { platform::prism_claim() };
        // The final used-ring entry may already have been consumed when
        // its coalesced interrupt arrives. Acknowledge its source before
        // EOI, but only the requested interrupt can satisfy this wait.
        if pending != u64::from(id) {
            let p = map().sources[pending as usize].load(Acquire);
            assert!(!p.is_null(), "unowned interrupt {}", pending);
            // SAFETY: route publishes an immutable board-lifetime source.
            let source = unsafe { &*p };
            (source.acknowledge)(source.address);
            finish(pending);
            continue;
        }
        let value = ack();
        finish(pending);
        return value;
    }
}
fn finish(pending: u64) {
    unsafe { platform::prism_complete(pending) }
}
pub fn park() {
    wait(DOORBELL, || ())
}
#[allow(dead_code)]
pub fn ports() -> impl Iterator<Item = (usize, u32, usize)> {
    map()
        .ports
        .chunks_exact(24)
        .map(|p| (word(p), word(&p[8..]).try_into().unwrap(), word(&p[16..])))
}
#[allow(dead_code)]
pub fn route(address: usize, id: u32, trigger: usize, acknowledge: fn(usize)) {
    let base = map().dist;
    assert!(id >= platform::PRIVATE && ports().any(|port| port == (address, id, trigger)));
    let source = alloc::boxed::Box::into_raw(alloc::boxed::Box::new(Source {
        address,
        acknowledge,
    }));
    assert!(
        map().sources[id as usize]
            .compare_exchange(core::ptr::null_mut(), source, Release, Relaxed)
            .is_ok(),
        "duplicate interrupt owner"
    );
    unsafe {
        platform::route_line(base, id as usize, trigger, get, put, |addr,v| {
            write_volatile(addr as *mut u64, v);
        });
        platform::prism_publish();
    }
}
