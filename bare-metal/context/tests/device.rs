// Independent modern MMIO register file. Reads of the DMA completion words
// are supplied by the simulated device. No emulated byte comes from Prism.
mod context {
    pub const SECTOR: usize = 512;
}
mod irq {
    pub struct Grant;
    pub fn route(_: usize, irq: u32, trigger: usize) -> Grant {
        assert_eq!((irq, trigger), (41, 1));
        super::device::event("grant");
        Grant
    }
    pub fn wait(_: &Grant) {
        super::device::event("wait");
    }
}
mod device {
    use std::cell::RefCell;
    use std::collections::{BTreeMap, VecDeque};
    use std::panic::{catch_unwind, AssertUnwindSafe};

    #[derive(Default)]
    struct Bus {
        regs: BTreeMap<usize, u32>,
        reads: BTreeMap<usize, VecDeque<u32>>,
        writes: Vec<(usize, u32)>,
        events: Vec<&'static str>,
        cursors: VecDeque<u16>,
        slots: BTreeMap<usize, u32>,
        responses: VecDeque<u8>,
        producer: Option<u16>,
        upper: u32,
    }
    thread_local! { static BUS:RefCell<Bus>=RefCell::new(Bus::default()); }
    fn bus<T>(f: impl FnOnce(&mut Bus) -> T) -> T {
        BUS.with(|slot| f(&mut slot.borrow_mut()))
    }
    pub fn event(name: &'static str) {
        bus(|b| b.events.push(name));
    }
    fn configure(writable: bool) {
        bus(|b| {
            *b = Bus::default();
            b.regs.extend([
                (0, 0x74726976),
                (4, 2),
                (8, 2),
                (0x10, if writable { 2 } else { 34 }),
                (0x100, 7),
                (0x104, 0),
                (0x108, 4096),
                (0x34, 16),
                (0x44, 0),
                (0xfc, 0),
            ]);
            b.upper = 1;
        });
    }
    fn get(_: usize, offset: usize) -> u32 {
        bus(|b| {
            if offset == 0x44 {
                b.events.push("ready?");
            }
            if let Some(v) = b.reads.get_mut(&offset) {
                return v.pop_front().expect("extra read");
            }
            if offset == 0x10 && b.regs[&0x14] == 1 {
                return b.upper;
            }
            b.regs[&offset]
        })
    }
    fn set(_: usize, offset: usize, v: u32) {
        bus(|b| {
            b.writes.push((offset, v));
            match (offset, v) {
                (0x50, 0) => b.events.push("notify"),
                (0x44, 1) => b.events.push("ready"),
                (0x44, 0) => b.events.push("withdraw"),
                (0x70, 15) => b.events.push("active"),
                (0x30, 0) => b.events.push("select"),
                (0x38 | 0x80 | 0x84 | 0x90 | 0x94 | 0xa0 | 0xa4, _) => assert_eq!(b.regs[&0x44], 0),
                _ => (),
            }
            b.regs.insert(offset, v);
        })
    }
    fn fence() {
        event("fence");
    }
    fn addr(b: &Bus, reg: usize) -> usize {
        b.regs[&reg] as usize | ((b.regs[&(reg + 4)] as usize) << 32)
    }
    fn store(p: &mut u16, v: u16) {
        bus(|b| {
            assert_eq!(p as *mut _ as usize, addr(b, 0x90) + 2);
            b.producer = Some(v);
            b.events.push("producer");
        });
        *p = v;
    }
    trait Response {
        fn read(&self) -> Self;
    }
    impl Response for u32 {
        fn read(&self) -> u32 {
            bus(|b| {
                let position = (self as *const _ as usize - addr(b, 0xa0)) / 4;
                if position == 0 {
                    b.events.push("cursor");
                    return (b.cursors.pop_front().expect("extra cursor") as u32) << 16;
                }
                b.slots[&position]
            })
        }
    }
    impl Response for u8 {
        fn read(&self) -> u8 {
            assert_eq!(*self, 255);
            bus(|b| b.responses.pop_front().expect("unexpected completion"))
        }
    }
    fn load<T: Response>(p: &T) -> T {
        p.read()
    }
    struct Buffers<'a>(&'a [(usize, *mut u8, usize)]);
    impl Buffers<'_> {
        fn len(&self) -> usize {
            self.0.len()
        }
        fn at(&self, i: usize) -> (usize, *mut u8, usize) {
            self.0[i]
        }
    }
    include!("../.local/system/device.rs");
    const SIZE: usize = 7 * 512;
    fn open(writable: bool, submitted: u16) -> Drive {
        let (queue, max_data, irq) = activate(0, 41, 1, writable, SIZE);
        Drive {
            base: 0,
            queue,
            irq,
            max_data,
            writable,
            bytes: SIZE,
            submitted,
        }
    }
    fn script(reg: usize, values: &[u32]) {
        bus(|b| b.reads.insert(reg, values.iter().copied().collect()));
    }

    #[test]
    fn coherent_observations_and_lifetime() {
        configure(false);
        // The first two capacity words never constituted a coherent size.
        script(0xfc, &[0, 1, 1, 1]);
        script(0x100, &[u32::MAX, 7]);
        script(0x104, &[u32::MAX, 0]);
        assert_eq!(probe(0, false, Some(SIZE)), Some(SIZE));
        bus(|b| b.reads.clear());
        assert_eq!(probe(0, false, Some(SIZE + 1)), None);
        assert_eq!(probe(0, true, None), None);
        script(0x70, &[3, 0, 11]);
        script(0xfc, &[1, 2, 2, 2]);
        script(0x108, &[1, 4096]);
        let drive = open(false, 0);
        assert_eq!(drive.max_data, 4096);
        bus(|b| {
            assert!(b.reads.values().all(VecDeque::is_empty));
            let writes = |reg| {
                b.writes
                    .iter()
                    .filter(|(r, _)| *r == reg)
                    .map(|(_, x)| *x)
                    .collect::<Vec<_>>()
            };
            assert_eq!(writes(0x70), [0, 1, 3, 11, 15]);
            assert_eq!(writes(0x24), [0, 1]);
            assert_eq!(writes(0x20), [34, 1]);
            assert_eq!(b.regs[&0x38], 16);
            assert_eq!(addr(b, 0x80), drive.queue.desc.as_ptr() as usize);
            assert_eq!(addr(b, 0x90), drive.queue.avail.as_ptr() as usize);
            assert_eq!(addr(b, 0xa0), drive.queue.used.as_ptr() as usize);
            assert_eq!(
                b.events,
                ["select", "ready?", "fence", "ready", "grant", "active"]
            );
            b.events.clear();
        });
        drop(drive);
        bus(|b| assert_eq!(b.events, ["select", "withdraw", "ready?", "fence"]));
    }
    #[test]
    fn withdrawn_before_reclamation() {
        configure(true);
        let d = open(true, 0);
        script(0x44, &[1]);
        assert!(catch_unwind(|| drop(d)).is_err());
    }
    #[test]
    fn changed_rights_and_capacity_fail_before_publication() {
        for failure in 0..6 {
            configure(false);
            assert_eq!(probe(0, false, None), Some(SIZE));
            match failure {
                0 => set(0, 0x100, 8),
                1 => set(0, 0x10, 2),
                2 => bus(|b| b.upper = 0),
                3 => script(0x70, &[0, 3]),
                4 => script(0x44, &[1]),
                5 => set(0, 0x34, 2),
                _ => unreachable!(),
            }
            assert!(catch_unwind(|| open(false, 0)).is_err());
            bus(|b| assert!(!b.events.contains(&"ready") && !b.events.contains(&"grant")));
        }
    }
    #[test]
    fn split_domain_and_optional_segment() {
        for maximum in [0, 1, 2, 3, 4, 7, 8, 9, 15, 16, 65535, u32::MAX] {
            configure(true);
            set(0, 0x34, maximum);
            set(0, 0x10, 0);
            script(0x108, &[]);
            let grant = catch_unwind(|| open(true, 0));
            let candidates = (0..u16::BITS)
                .map(|i| 1usize << i)
                .filter(|&n| n >= 3 && n <= maximum as usize);
            if let Some(n) = candidates.max() {
                let d = grant.unwrap();
                assert_eq!(d.queue.desc.len(), n);
                assert_eq!(d.queue.requests.len(), n / 3);
                assert_eq!(d.queue.used.len(), 1 + 2 * n);
                assert_eq!(d.queue.avail.len(), 2 + n);
                assert_eq!(d.max_data, u32::MAX as usize - 1);
            } else {
                assert!(grant.is_err())
            }
        }
    }
    fn response(start: u16, order: &[u32], cursors: &[u16], len: u32) {
        bus(|b| {
            b.events.clear();
            b.cursors.extend(cursors);
            for (i, head) in order.iter().enumerate() {
                let slot = (start as usize + i) % 16;
                b.slots.insert(1 + 2 * slot, *head);
                b.slots.insert(2 + 2 * slot, len);
                b.responses.push_back(0);
            }
        });
    }
    #[test]
    fn every_full_queue_order_and_partition_across_wrap() {
        fn visit(heads: &mut [u32], at: usize, check: &mut impl FnMut(&[u32])) {
            if at == heads.len() {
                return check(heads);
            }
            for i in at..heads.len() {
                heads.swap(i, at);
                visit(heads, at + 1, check);
                heads.swap(i, at);
            }
        }
        configure(false);
        let start = u16::MAX - 2;
        let mut d = open(false, start);
        let mut data = vec![[0u8; 512]; d.queue.requests.len()];
        let items: Vec<_> = data
            .iter_mut()
            .enumerate()
            .map(|(i, v)| (512 * i, v.as_mut_ptr(), v.len()))
            .collect();
        let mut heads: Vec<_> = (0..items.len() as u32).map(|i| 3 * i).collect();
        assert_eq!(heads.len(), 5);
        visit(&mut heads, 0, &mut |order| {
            // Each internal boundary can expose a new cursor or coalesce.
            for cuts in 0..1usize << (order.len() - 1) {
                let cursors: Vec<_> = (1..=order.len())
                    .filter(|&i| i == order.len() || cuts & (1 << (i - 1)) != 0)
                    .map(|i| start.wrapping_add(i as u16))
                    .collect();
                d.submitted = start;
                response(start, order, &cursors, 513);
                unsafe { d.submit(Buffers(&items), false) };
                assert_eq!(Some(&d.submitted), cursors.last());
                assert!(d.queue.requests.iter().all(|r| r.expected == 0));
                bus(|b| assert!(b.cursors.is_empty() && b.responses.is_empty()));
            }
        });
    }
    #[test]
    fn wrapped_disjoint_and_coalesced() {
        for write in [false, true] {
            configure(write);
            let mut d = open(write, u16::MAX - 1);
            let mut data = [[0u8; 512]; 3];
            let items: Vec<_> = data
                .iter_mut()
                .enumerate()
                .map(|(i, v)| (512 * i, v.as_mut_ptr(), 512))
                .collect();
            // A stale notification, then a batch, then a single result.
            response(
                d.submitted,
                &[6, 0, 3],
                &[u16::MAX - 1, 0, 1],
                if write { 1 } else { 513 },
            );
            unsafe { d.submit(Buffers(&items), write) };
            assert_eq!(d.submitted, 1);
            for i in 0..3 {
                let r = &d.queue.requests[i];
                assert_eq!(r.expected, 0);
                assert_eq!(r.header, [write as u64, i as u64]);
                assert_eq!(d.queue.avail[2 + (14 + i) % 16], 3 * i as u16);
                let desc = &d.queue.desc[3 * i..][..3];
                assert_eq!(desc[0].addr, r.header.as_ptr() as u64);
                assert_eq!(
                    (desc[0].len, desc[0].flags, desc[0].next),
                    (16, 1, (3 * i + 1) as u16)
                );
                assert_eq!(desc[1].addr, items[i].1 as u64);
                assert_eq!(
                    (desc[1].len, desc[1].flags, desc[1].next),
                    (512, if write { 1 } else { 3 }, (3 * i + 2) as u16)
                );
                assert_eq!(desc[2].addr, core::ptr::addr_of!(r.status) as u64);
                assert_eq!((desc[2].len, desc[2].flags, desc[2].next), (1, 2, 0));
            }
            bus(|b| {
                assert_eq!(b.producer, Some(1));
                assert!(b.cursors.is_empty() && b.responses.is_empty());
                let mut expected = vec!["fence", "producer", "fence", "notify"];
                for _ in 0..3 {
                    expected.extend(["wait", "fence", "cursor", "fence"])
                }
                expected.push("fence");
                assert_eq!(b.events, expected);
            });
        }
    }
    #[test]
    fn invalid_completions_and_invalid_borrows() {
        for fault in 0..10 {
            configure(false);
            let mut d = open(false, 0);
            let mut data = [0u8; 1024];
            let mut parts = [
                (0, data.as_mut_ptr(), 512),
                (512, data[512..].as_mut_ptr(), 512),
            ];
            response(0, &[3, 0], &[2], 513);
            match fault {
                0 => bus(|b| b.slots.insert(3, 3)),
                1 => bus(|b| b.slots.insert(1, 1)),
                2 => bus(|b| b.slots.insert(1, 6)),
                3 => bus(|b| b.slots.insert(2, 512)),
                4 => {
                    bus(|b| b.responses[0] = 1);
                    None
                }
                5 => {
                    bus(|b| b.cursors[0] = 3);
                    None
                }
                6 => {
                    parts[0].0 = 1;
                    None
                }
                7 => {
                    parts[1].0 = SIZE;
                    None
                }
                8 => {
                    parts[0].2 = 513;
                    None
                }
                _ => None,
            };
            assert!(catch_unwind(AssertUnwindSafe(|| unsafe {
                d.submit(Buffers(&parts), fault == 9)
            }))
            .is_err());
            if fault >= 6 {
                bus(|b| assert!(b.producer.is_none() && !b.events.contains(&"notify")))
            }
        }
    }
}
