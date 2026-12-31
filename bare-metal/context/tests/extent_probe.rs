// Linked with the same QEMU plugin ABI as observer.rs by extent_trace.py.
// Only the primary may mutate the partition. Sample it at linked boundaries
// after all stores for the effect and before the next guest instruction.
use std::os::unix::fs::FileExt;
use std::fs::File;

// Observe address and width only, on the independently decoded indexed
// instructions. No guest operand bytes are copied into the observer.
type Access = extern "C" fn(c_uint, u32, u64, Handle);
extern "C" {
    fn qemu_plugin_register_vcpu_mem_cb(insn: Handle, cb: Access, flags: c_int, rw: c_int, data: Handle);
    fn qemu_plugin_mem_size_shift(info: u32) -> c_uint;
    fn qemu_plugin_mem_is_store(info: u32) -> bool;
}
const READ_WRITE: c_int = 3; // QEMU_PLUGIN_MEM_RW
extern "C" fn lookup(_: c_uint, info: u32, address: u64, data: Handle) {
    let t = TRACE.get().unwrap();
    let offset = (address as usize).checked_sub(START).unwrap();
    assert!(offset < LENGTH && offset.is_multiple_of(WIDTH));
    unsafe {
        assert!(!qemu_plugin_mem_is_store(info));
        assert_eq!(1usize << qemu_plugin_mem_size_shift(info), WIDTH);
    }
    *t.reads.lock().unwrap().entry((data as usize, offset / WIDTH)).or_default() += 1;
}

struct Trace {
    pending: Mutex<Option<(usize, Inventory)>>,
    reads: Mutex<std::collections::BTreeMap<(usize, usize), u64>>,
    sites: HashMap<usize, bool>,
    ram: File,
    origin: usize,
    space: usize,
    sink: Mutex<BufWriter<File>>,
}
static TRACE: OnceLock<Trace> = OnceLock::new();

impl Trace {
    fn load<const N: usize>(&self, at: usize) -> [usize; N] {
        let mut buf = [[0; size_of::<usize>()]; N];
        self.ram.read_exact_at(buf.as_flattened_mut(), (at-self.origin) as u64).unwrap();
        buf.map(usize::from_le_bytes)
    }
    fn complement(&self, address: usize, lo: usize, hi: usize, out: &mut impl Write) {
        if address == 0 {
            return;
        }
        let width = size_of::<Free>();
        assert!(lo <= address && address + width <= hi && address.is_multiple_of(width));
        let row: Free = self.load(address);
        // The admitted interval ABI stores the low height digit in
        // end % record_width. Only the aligned quotient is an address.
        let end = row[END] - row[END] % width;
        assert!(address < end && end <= hi);
        self.complement(row[LEFT], lo, address, out);
        for n in [address, end] {
            out.write_all(&n.to_le_bytes()).unwrap();
        }
        self.complement(row[RIGHT], end, hi, out);
    }
}
fn record(t: &Trace, pc: usize, state: Inventory, out: &mut impl Write) {
    for n in [pc].into_iter().chain(state) {
        out.write_all(&n.to_le_bytes()).unwrap();
    }
    t.complement(state[HEAD], state[BASE], state[FRONTIER], out);
    out.write_all(&0usize.to_le_bytes()).unwrap();
}
extern "C" fn observe(cpu: c_uint, data: Handle) {
    assert_eq!(cpu, 0);
    let t = TRACE.get().unwrap();
    record(t, data as usize, t.load(t.space), &mut *t.sink.lock().unwrap());
}
// Displacement alone cannot name an owner. Pair the primary's pre-store
// inventory with the effective address supplied by the completed store.
extern "C" fn before(cpu: c_uint, data: Handle) {
    if cpu == 0 {
        let t = TRACE.get().unwrap();
        assert!(t.pending.lock().unwrap().replace((data as usize, t.load(t.space))).is_none());
    }
}
extern "C" fn stored(cpu: c_uint, info: u32, address: u64, data: Handle) {
    let t = TRACE.get().unwrap();
    if cpu != 0 {
        assert_ne!(address as usize, BOUND);
        return;
    }
    let (pc, state) = t.pending.lock().unwrap().take().unwrap();
    assert_eq!(pc, data as usize);
    if address as usize != BOUND {
        return;
    }
    let bytes = unsafe {
        assert!(qemu_plugin_mem_is_store(info));
        1usize << qemu_plugin_mem_size_shift(info)
    };
    assert_eq!(bytes, WORD);
    let mut out = t.sink.lock().unwrap();
    // The sole observed write is inside the inventory, so the disjoint
    // free-record tree is identical on both sides of this store.
    assert!(BOUND + bytes <= state[BASE]);
    record(t, pc, state, &mut *out);
    out.write_all(&address.to_le_bytes()).unwrap();
    out.write_all(&bytes.to_le_bytes()).unwrap();
    let i = STORES.binary_search(&pc).unwrap();
    record(t, AFTER[i], t.load(t.space), &mut *out);
}

extern "C" fn translate(_: u64, tb: Handle) {
    let t = TRACE.get().unwrap();
    unsafe {
        for i in 0..qemu_plugin_tb_n_insns(tb) {
            let insn = qemu_plugin_tb_get_insn(tb, i);
            let pc = qemu_plugin_insn_vaddr(insn) as usize;
            if LOADS.binary_search(&pc).is_ok() {
                qemu_plugin_register_vcpu_mem_cb(insn, lookup, NO_REGISTERS, READ_WRITE, pc as Handle);
            }
            if STORES.binary_search(&pc).is_ok() {
                qemu_plugin_register_vcpu_insn_exec_cb(insn, before, NO_REGISTERS, pc as Handle);
                qemu_plugin_register_vcpu_mem_cb(insn, stored, NO_REGISTERS, READ_WRITE, pc as Handle);
            } else if t.sites.contains_key(&pc) && AFTER.binary_search(&pc).is_err() {
                qemu_plugin_register_vcpu_insn_exec_cb(insn, observe, NO_REGISTERS, pc as Handle);
            }
        }
    }
}
extern "C" fn finish(_: u64, _: Handle) {
    assert!(TRACE.get().unwrap().pending.lock().unwrap().is_none());
    let mut out = TRACE.get().unwrap().sink.lock().unwrap();
    out.write_all(&0usize.to_le_bytes()).unwrap();
    out.flush().unwrap();
    let mut counts = BufWriter::new(OpenOptions::new().write(true).create_new(true)
        .open(std::env::var_os("PRISM_LOOKUPS").unwrap()).unwrap());
    for ((pc, slot), total) in TRACE.get().unwrap().reads.lock().unwrap().iter() {
        writeln!(counts, "{pc} {slot} {total}").unwrap();
    }
    counts.flush().unwrap();
}

#[no_mangle]
pub unsafe extern "C" fn qemu_plugin_install(
    id: u64, info: *const Info, _: c_int, _: Handle
) -> c_int {
    if !(*info).system || size_of::<usize>() != WORD {
        return -1;
    }
    let ram = File::open(std::env::var_os("PRISM_WORK").unwrap()).unwrap();
    let file = OpenOptions::new().write(true).create_new(true)
        .open(std::env::var_os("PRISM_EVENTS").unwrap()).unwrap();
    let trace = Trace { pending: Mutex::default(), reads: Mutex::default(), ram, origin: ORIGIN, space: SPACE, sites: HashMap::from(SITES),
                        sink: Mutex::new(BufWriter::new(file)) };
    assert!(TRACE.set(trace).is_ok());
    qemu_plugin_register_vcpu_tb_trans_cb(id, translate);
    qemu_plugin_register_atexit_cb(id, finish, std::ptr::null_mut());
    0
}
