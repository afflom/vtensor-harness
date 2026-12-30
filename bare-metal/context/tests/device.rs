// Execute the generated transport on an independent register file. Device
// responses are supplied by this test, never by the production projection.
mod context {
    pub const SECTOR: usize = 512;
}
mod irq {
    pub fn route(_: usize, irq: u32, trigger: usize, _: fn(usize)) {
        assert_eq!((irq, trigger), (41, 1));
    }
}
mod device {
    use std::cell::RefCell;
    use std::collections::BTreeMap;
    #[derive(Clone, Copy, Default)]
    struct Desc {
        addr: u64,
        len: u32,
        flags: u16,
        next: u16,
    }
    #[derive(Default)]
    struct Request {
        header: [u64; 2],
        status: u8,
        expected: u32,
    }
    struct Ring {
        desc: Vec<Desc>,
        avail: Vec<u16>,
        used: Vec<u32>,
    }
    impl Ring {
        fn new(n: usize) -> Self {
            Self {
                desc: vec![Desc::default(); n],
                avail: vec![0; n + 2],
                used: vec![0; 2 * n + 1],
            }
        }
    }
    thread_local! {
        static REGS: RefCell<BTreeMap<usize,u32>>=RefCell::new(BTreeMap::new());
        static PHASE: RefCell<Vec<u32>>=const {RefCell::new(Vec::new())};
    }
    fn get(_: usize, offset: usize) -> u32 {
        REGS.with(|m| {
            let m = m.borrow();
            if offset == 0x10 && m.get(&0x14) == Some(&1) {
                return 1;
            }
            m.get(&offset).copied().unwrap_or(0)
        })
    }
    fn set(_: usize, offset: usize, v: u32) {
        if offset == 0x70 {
            PHASE.with(|p| p.borrow_mut().push(v));
        }
        REGS.with(|m| m.borrow_mut().insert(offset, v));
    }
    fn fence() {}
    include!("../.local/system/device.rs");
    #[test]
    fn negotiated_transfer_and_rights() {
        for (offset, value) in [
            (0, 0x74726976),
            (4, 2),
            (8, 2),
            (0x10, 34),
            (0x100, 7),
            (0x108, 4096),
            (0x34, 16),
        ] {
            set(0, offset, value);
        }
        let capacity = 7 * super::context::SECTOR;
        assert_eq!(probe(0, false, Some(capacity)), Some(capacity));
        assert_eq!(probe(0, false, Some(capacity + 1)), None);
        assert_eq!(probe(0, true, None), None);
        let (mut q, limit) = activate(0, 41, 1, false);
        assert_eq!(limit, 4096);
        PHASE.with(|p| assert_eq!(*p.borrow(), [0, 1, 3, 11, 15]));
        assert_eq!(get(0, 0x38), 16);
        assert_eq!(get(0, 0x44), 1);
        let mut bytes = [0u8; 1024];
        for write in [false, true] {
            let mut req = Request::default();
            describe(
                &mut q.desc,
                &mut req,
                CHAIN,
                512,
                bytes.as_mut_ptr(),
                bytes.len(),
                write,
            );
            assert_eq!(req.header, [write as u64, 1]);
            assert_ne!(req.status, SUCCESS);
            assert_eq!(req.expected, if write { 1 } else { 1025 });
            let entries = &q.desc[CHAIN..][..CHAIN];
            assert_eq!(entries[0].len, 16);
            assert_eq!(entries[0].flags, 1);
            assert_eq!(entries[0].next as usize, CHAIN + 1);
            assert_eq!(entries[1].addr, bytes.as_ptr() as u64);
            assert_eq!(entries[1].len, 1024);
            assert_eq!(entries[1].flags, if write { 1 } else { 3 });
            assert_eq!(entries[1].next as usize, CHAIN + 2);
            assert_eq!(entries[2].flags, 2);
            assert_eq!(entries[2].len, 1);
            assert_eq!(entries[2].addr, core::ptr::addr_of!(req.status) as u64);
        }
        notify(0);
        set(0, 0x60, 1);
        acknowledge(0);
        assert_eq!(get(0, 0x64), 1);
    }
    #[test]
    #[should_panic(expected = "block configuration changed")]
    fn changed_geometry_never_settles() {
        set(0, 0x60, 2);
        acknowledge(0);
    }
}
