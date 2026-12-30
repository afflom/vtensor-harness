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
mod platform {
    pub use super::physical::*;
    use super::{Access, LOG};
    use std::cell::RefCell;
    use std::collections::VecDeque;

    thread_local! {
        pub static PENDING: RefCell<VecDeque<u64>> = const {RefCell::new(VecDeque::new())};
    }
    pub unsafe fn prism_claim() -> u64 {
        PENDING.with(|pending| pending.borrow_mut().pop_front().expect("unexpected claim"))
    }
    pub unsafe fn prism_complete(id: u64) {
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
    fn acknowledge(port: usize) {
        LOG.with(|log| log.borrow_mut().push(Access::Ack(port)));
    }
    // Stable, aligned storage backing one distributor and redistributor.
    fn space(bytes: usize) -> usize {
        let data = vec![0u64; bytes / 8].leak();
        data.as_mut_ptr() as usize
    }
    let dist = space(0x10000);
    let local = space(0x20000);
    unsafe { core::ptr::write_volatile((dist + 4) as *mut u32, 1) }
    let data: Vec<u8> = [dist, 1, local, 0x20000, 101, 32, 1, 202, 33, 4]
        .into_iter()
        .flat_map(usize::to_le_bytes)
        .collect();
    irq::init(data.leak());
    irq::route(101, 32, 1, acknowledge);
    irq::route(202, 33, 4, acknowledge);
    irq::notify(irq::redistributor(0));
    assert_eq!(
        trace(),
        [
            Access::Distribute(dist),
            Access::Listen(local),
            Access::Publish,
            Access::Publish,
            Access::Signal(local)
        ]
    );
    assert!(std::panic::catch_unwind(|| irq::route(101, 32, 1, acknowledge)).is_err());
    assert!(std::panic::catch_unwind(|| irq::route(101, 33, 4, acknowledge)).is_err());
    for id in [32, 33, platform::DOORBELL] {
        for prefix in [
            vec![],
            vec![32],
            vec![33],
            vec![32, 33],
            vec![33, 32],
            vec![32, 32, 33],
        ] {
            let mut expected = Vec::new();
            let mut sequence = Vec::new();
            for &other in prefix.iter().filter(|&&value| value != id) {
                sequence.push(u64::from(other));
                expected.push(Access::Ack(if other == 32 { 101 } else { 202 }));
                expected.push(Access::Eoi(other.into()));
            }
            sequence.push(id.into());
            platform::PENDING.with(|q| q.borrow_mut().extend(sequence));
            if id == platform::DOORBELL {
                irq::park();
            } else {
                expected.push(Access::Ack(303));
                assert_eq!(
                    irq::wait(id, || {
                        acknowledge(303);
                        id
                    }),
                    id
                );
            }
            expected.push(Access::Eoi(id.into()));
            assert_eq!(trace(), expected);
            platform::PENDING.with(|q| assert!(q.borrow().is_empty()));
        }
    }
    platform::PENDING.with(|q| q.borrow_mut().push_back(34));
    assert!(std::panic::catch_unwind(irq::park).is_err());
    assert!(trace().is_empty());
}
