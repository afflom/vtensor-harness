// Compare the emitted indexed GICv3 line mapping with a sequential
// register-file oracle. No devices, firmware or native pointers are used.
#[allow(dead_code)]
mod physical {
    include!("../.local/system/platform.rs");
}
use std::cell::RefCell;

#[derive(Debug, PartialEq, Eq)]
enum Access {
    Distribute(usize),
    Listen(usize),
    Signal(usize),
    Publish,
    Ack(usize),
    Eoi(u64),
    Read(usize),
    Store(usize, u32),
    Affinity(usize, u64),
}

thread_local! {
    static LOG: RefCell<Vec<Access>> = const {RefCell::new(Vec::new())};
}
fn original(addr: usize) -> u32 {
    (addr as u32).rotate_left(9) ^ 0x5555_aaaa
}
fn read(addr: usize) -> u32 {
    LOG.with(|log| log.borrow_mut().push(Access::Read(addr)));
    original(addr)
}
fn store(addr: usize, value: u32) {
    LOG.with(|log| log.borrow_mut().push(Access::Store(addr, value)));
}
fn route(addr: usize, value: u64) {
    LOG.with(|log| log.borrow_mut().push(Access::Affinity(addr, value)));
}
fn trace() -> Vec<Access> {
    LOG.with(|log| log.take())
}

#[test]
fn every_spi_and_trigger_preserves_its_neighbours() {
    // Advance a one-hot cursor, then carry into the next register.
    let base = 0x800_0000;
    let mut group = base + 0x84;
    let mut config = base + 0xc08;
    let mut router = base + 0x6100;
    let (mut bit, mut trigger) = (1u32, 2u32);
    for id in 32..1020 {
        for edge in [true, false] {
            physical::route_line(base, id, if edge { 1 } else { 4 }, read, store, route);
            let mode = if edge {
                original(config) | trigger
            } else {
                original(config) & !trigger
            };
            assert_eq!(
                trace(),
                [
                    Access::Read(config),
                    Access::Store(config, mode),
                    Access::Affinity(router, 0),
                    Access::Read(group),
                    Access::Store(group, original(group) | bit),
                    Access::Store(group + 0x200, bit),
                    Access::Store(group + 0x80, bit),
                ],
                "line {id}, edge {edge}"
            );
        }
        router += 8;
        bit = bit.rotate_left(1);
        trigger = trigger.rotate_left(2);
        if bit == 1 {
            group += 4;
        }
        if trigger == 2 {
            config += 4;
        }
    }
}

#[test]
fn invalid_line_or_trigger_refused_before_first_effect() {
    for (id, mode) in [
        (0, 1),
        (31, 4),
        (1020, 1),
        (usize::MAX, 1),
        (32, 0),
        (32, 2),
        (32, 5),
    ] {
        assert!(std::panic::catch_unwind(|| {
            physical::route_line(0, id, mode, read, store, route)
        })
        .is_err());
        assert!(trace().is_empty());
    }
}

#[test]
fn line_capacity_excludes_special_acknowledgements() {
    for index in 0..32 {
        for unrelated in [0, !31] {
            let lines = physical::line_count(index | unrelated);
            assert_eq!(lines, (0..1020).filter(|id| id / 32 <= index).count());
        }
    }
    for attr in 0..=u8::MAX {
        let affinity = 0x1234_5678;
        let ty = (affinity << 32) | u64::from(attr);
        let (actual, last, stride) = physical::redistributor_region(ty);
        assert_eq!(actual, affinity as usize);
        assert_eq!(last, attr & 16 != 0);
        assert_eq!(stride, if attr & 2 != 0 { 0x40000 } else { 0x20000 });
    }
}

// Exercise the production source registry and dispatcher without privileged
// access. A foreign device must settle exactly once before the awaited line.
extern crate alloc;
#[path = "../src/irq.rs"]
mod irq;
mod team {
    use std::cell::Cell;
    thread_local! { pub static PRIMARY:Cell<bool>=const { Cell::new(true) }; }
    pub fn owner() -> bool {
        PRIMARY.with(Cell::get)
    }
}
mod platform {
    pub use super::physical::*;
    use super::{Access, LOG};
    use std::cell::RefCell;
    use std::collections::VecDeque;

    thread_local! {
        pub static DEVICES: RefCell<Vec<usize>>=const{RefCell::new(Vec::new())};
        pub static PENDING: RefCell<VecDeque<u64>> = const {RefCell::new(VecDeque::new())};
    }
    pub unsafe fn prism_claim() -> u64 {
        PENDING.with(|pending| pending.borrow_mut().pop_front().expect("unexpected claim"))
    }
    pub unsafe fn prism_complete(id: u64) {
        // Check every real ACK register at the precise EOI boundary.
        DEVICES.with(|ports| {
            for (i, &port) in ports.borrow().iter().enumerate() {
                let ack = (port + 0x64) as *mut u32;
                let value = core::ptr::read_volatile(ack);
                if i as u64 + 32 == id {
                    assert_eq!(
                        value,
                        core::ptr::read_volatile((port + 0x60) as *const u32) & 1
                    );
                    LOG.with(|log| log.borrow_mut().push(Access::Ack(port)));
                    core::ptr::write_volatile(ack, u32::MAX);
                } else {
                    assert_eq!(value, u32::MAX, "acknowledged another device");
                }
            }
        });
        LOG.with(|log| log.borrow_mut().push(Access::Eoi(id)));
    }
    pub unsafe fn prism_distribute(dist: usize) {
        LOG.with(|log| log.borrow_mut().push(Access::Distribute(dist)));
    }
    pub unsafe fn prism_listen(base: usize) {
        LOG.with(|log| log.borrow_mut().push(Access::Listen(base)));
    }
    pub unsafe fn prism_publish() {
        LOG.with(|log| log.borrow_mut().push(Access::Publish));
    }
    pub unsafe fn prism_signal(base: usize) {
        LOG.with(|log| log.borrow_mut().push(Access::Signal(base)));
    }
}

#[test]
fn claims_settle_at_their_owners() {
    // Stable, aligned storage backing one distributor and redistributor.
    fn space(bytes: usize) -> usize {
        let data = vec![0u64; bytes / 8].leak();
        data.as_mut_ptr() as usize
    }
    let dist = space(0x10000);
    let local = space(0x20000);
    unsafe { core::ptr::write_volatile((dist + 4) as *mut u32, 31) }
    let n = usize::BITS as usize + 1;
    let mut words = vec![dist, 1, local, 0x20000];
    let mut ports = Vec::new();
    for index in 0..n {
        let addr = space(512);
        unsafe {
            core::ptr::write_volatile((addr + 0x60) as *mut u32, (index % 2) as u32 | !3u32);
            core::ptr::write_volatile((addr + 0x64) as *mut u32, u32::MAX);
        }
        ports.push(addr);
        words.extend([addr, 32 + index, if index == 0 { 1 } else { 4 }]);
    }
    platform::DEVICES.with(|list| list.replace(ports.clone()));
    let data: Vec<u8> = words.into_iter().flat_map(usize::to_le_bytes).collect();
    irq::init(data.leak());
    assert_eq!(irq::footprint(), (1020, n, 0));
    assert_eq!(irq::ports().count(), n);
    team::PRIMARY.with(|v| v.set(false));
    assert!(std::panic::catch_unwind(|| irq::route(ports[0], 32, 1)).is_err());
    team::PRIMARY.with(|v| v.set(true));
    assert!(std::panic::catch_unwind(|| irq::route(ports[0], 32, 4)).is_err());
    assert!(std::panic::catch_unwind(|| irq::route(ports[0], 33, 4)).is_err());
    assert_eq!(irq::footprint(), (1020, n, 0));
    let last = 32 + usize::BITS;
    let a = irq::route(ports[0], 32, 1);
    let b = irq::route(ports[1], 33, 4);
    let c = irq::route(ports[n - 1], last, 4);
    assert_eq!(irq::footprint(), (1020, n, 2 * size_of::<usize>()));
    irq::notify(irq::redistributor(0));
    assert_eq!(
        trace(),
        [
            Access::Distribute(dist),
            Access::Listen(local),
            Access::Publish,
            Access::Publish,
            Access::Publish,
            Access::Signal(local)
        ]
    );
    assert!(std::panic::catch_unwind(|| irq::route(ports[0], 32, 1)).is_err());
    for (id, grant) in [
        (32, &a),
        (33, &b),
        (last, &c),
        (platform::DOORBELL, &irq::worker()),
    ] {
        for prefix in [
            vec![],
            vec![32],
            vec![33],
            vec![32, 33],
            vec![last, 33, 32],
            vec![32, 32, 33, last],
        ] {
            let mut expected = Vec::new();
            for line in prefix.into_iter().filter(|&i| i != id).chain([id]) {
                platform::PENDING.with(|q| q.borrow_mut().push_back(line.into()));
                if line != platform::DOORBELL {
                    expected.push(Access::Ack(ports[(line - 32) as usize]));
                }
                expected.push(Access::Eoi(line.into()));
            }
            irq::wait(grant);
            assert_eq!(trace(), expected);
            platform::PENDING.with(|q| assert!(q.borrow().is_empty()));
        }
    }
    for id in [34, 1019, platform::DOORBELL ^ 1] {
        platform::PENDING.with(|q| q.borrow_mut().push_back(id.into()));
        assert!(std::panic::catch_unwind(irq::park).is_err());
        assert!(trace().is_empty());
    }
    for grant in [&a, &b] {
        unsafe { core::ptr::write_volatile((ports[0] + 0x60) as *mut u32, 2) };
        platform::PENDING.with(|q| q.borrow_mut().push_back(32));
        assert!(std::panic::catch_unwind(|| irq::wait(grant)).is_err());
        assert!(trace().is_empty());
        assert_eq!(
            unsafe { core::ptr::read_volatile((ports[0] + 0x64) as *const u32) },
            u32::MAX
        );
    }
}
