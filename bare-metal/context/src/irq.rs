// Arm GICv3 on the QEMU virt board. Keep IRQ exceptions masked and
// acknowledge synchronously after WFI. Pending signals survive a race
// between checking a mailbox and sleeping. No interrupt uses the heap.
use core::{
    arch::asm,
    ptr::{read_volatile, write_volatile},
    sync::atomic::{AtomicPtr, Ordering::*},
};

const IGROUPR: usize = 0x80;
const ISENABLER: usize = 0x100;
const ISPENDR: usize = 0x200;
const ICPENDR: usize = 0x280;
const ICFGR: usize = 0xc00;
const SGI_FRAME: usize = 1 << 16;
const WAKER: usize = 0x14;
const TYPER: usize = 8;
const DOORBELL: u32 = 0; // Private SGI reserved by this runtime.
const SPECIAL: u64 = 1020;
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
    let interrupts = 32 * ((get(dist + 4) & 31) + 1);
    let config = alloc::boxed::Box::into_raw(alloc::boxed::Box::new(Map {
        sources: (0..interrupts)
            .map(|_| AtomicPtr::new(core::ptr::null_mut()))
            .collect(),
        dist,
        regions,
        ports,
    }));
    assert!(MAP.swap(config, AcqRel).is_null());
    // Affinity routing and group 1, single security state.
    put(dist, get(dist) | (1 << 4) | (1 << 1));
    while get(dist) & (1 << 31) != 0 {
        core::hint::spin_loop();
    }
    cpu(redistributor(0));
}
pub fn redistributor(affinity: usize) -> usize {
    let id = (affinity & 0xff_ffff) | ((affinity >> 32) << 24);
    for pair in map().regions.chunks_exact(16) {
        let mut base = word(pair);
        let limit = base + word(&pair[8..]);
        while base + 2 * SGI_FRAME <= limit {
            let ty = unsafe { read_volatile((base + TYPER) as *const u64) };
            if (ty >> 32) as usize == id {
                return base;
            }
            if ty & (1 << 4) != 0 {
                break;
            }
            base += if ty & 2 != 0 {
                4 * SGI_FRAME
            } else {
                2 * SGI_FRAME
            };
        }
    }
    panic!("missing GIC redistributor")
}
fn enable(base: usize, intid: u32) {
    let bank = base + (intid as usize / 32) * 4;
    let bit = 1u32 << (intid % 32);
    put(bank + IGROUPR, get(bank + IGROUPR) | bit);
    put(bank + ICPENDR, bit);
    put(bank + ISENABLER, bit);
}
pub fn cpu(base: usize) {
    unsafe {
        asm!("msr daifset, #2", "isb", options(nostack));
    }
    put(base + WAKER, get(base + WAKER) & !(1 << 1));
    while get(base + WAKER) & (1 << 2) != 0 {
        core::hint::spin_loop();
    }
    enable(base + SGI_FRAME, DOORBELL);
    unsafe {
        asm!("msr icc_sre_el1, {one}","isb","msr icc_pmr_el1, {mask}",
             "msr icc_ctlr_el1, xzr","msr icc_igrpen1_el1, {one}","isb",
             one=in(reg)1usize,mask=in(reg)255usize,options(nostack));
    }
}
pub fn notify(base: usize) {
    unsafe {
        asm!("dsb ishst", options(nostack));
    }
    put(base + SGI_FRAME + ISPENDR, 1 << DOORBELL);
}
// Acknowledge a real interrupt. WFI can also return spuriously.
pub fn wait<T>(id: u32, ack: impl FnOnce() -> T) -> T {
    loop {
        let pending: u64;
        unsafe {
            asm!("dsb sy","wfi","mrs {}, icc_iar1_el1",out(reg) pending,options(nostack));
        }
        if pending >= SPECIAL {
            continue;
        }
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
    unsafe {
        asm!("dsb sy","msr icc_eoir1_el1, {}","isb",in(reg) pending,options(nostack));
    }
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
    assert!(id >= 32 && ports().any(|port| port == (address, id, trigger)));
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
    let cfg = base + ICFGR + (id as usize / 16) * 4;
    let edge = 2 << (2 * (id % 16));
    put(
        cfg,
        if trigger == 1 {
            get(cfg) | edge
        } else {
            get(cfg) & !edge
        },
    );
    // SPI affinity 0 is the sole owner of the block queues.
    unsafe { write_volatile((base + 0x6000 + 8 * id as usize) as *mut u64, 0) }
    enable(base, id);
    unsafe {
        asm!("dsb sy", options(nostack));
    }
}
