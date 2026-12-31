// Linked with the same QEMU plugin ABI as observer.rs by extent_trace.py.
// Only the primary may mutate the partition. Sample it at linked boundaries
// after all stores for the effect and before the next guest instruction.
use std::os::unix::fs::FileExt;
use std::fs::File;

struct Trace {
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
extern "C" fn observe(cpu: c_uint, data: Handle) {
    assert_eq!(cpu, 0);
    let t = TRACE.get().unwrap();
    let pc = data as usize;
    let mut out = t.sink.lock().unwrap();
    let state: Inventory = t.load(t.space);
    for n in [pc].into_iter().chain(state) {
        out.write_all(&n.to_le_bytes()).unwrap();
    }
    if t.sites[&pc] {
        t.complement(state[HEAD], state[BASE], state[FRONTIER], &mut *out);
        out.write_all(&0usize.to_le_bytes()).unwrap();
    }
}

extern "C" fn translate(_: u64, tb: Handle) {
    let t = TRACE.get().unwrap();
    unsafe {
        for i in 0..qemu_plugin_tb_n_insns(tb) {
            let insn = qemu_plugin_tb_get_insn(tb, i);
            let pc = qemu_plugin_insn_vaddr(insn) as usize;
            if t.sites.contains_key(&pc) {
                qemu_plugin_register_vcpu_insn_exec_cb(insn, observe, NO_REGISTERS, pc as Handle);
            }
        }
    }
}
extern "C" fn finish(_: u64, _: Handle) {
    let mut out = TRACE.get().unwrap().sink.lock().unwrap();
    out.write_all(&0usize.to_le_bytes()).unwrap();
    out.flush().unwrap();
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
    let trace = Trace { ram, origin: ORIGIN, space: SPACE, sites: HashMap::from(SITES),
                        sink: Mutex::new(BufWriter::new(file)) };
    assert!(TRACE.set(trace).is_ok());
    qemu_plugin_register_vcpu_tb_trans_cb(id, translate);
    qemu_plugin_register_atexit_cb(id, finish, std::ptr::null_mut());
    0
}
