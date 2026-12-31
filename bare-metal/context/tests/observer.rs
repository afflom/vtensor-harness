// Test-only QEMU plugin ABI v1. The harness supplies the exact linked sites.
// This library never reads guest memory or modifies instruction state.
use std::collections::HashMap;
use std::ffi::{c_int, c_uint, c_void};
use std::fs::{read_to_string, OpenOptions};
use std::io::{BufWriter, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};

#[no_mangle]
pub static qemu_plugin_version: c_int = 1;

#[repr(C)]
pub struct Info {
    target: *const i8,
    minimum: c_int,
    current: c_int,
    system: bool,
    initial: c_int,
    maximum: c_int,
}
type Handle = *mut c_void;
type Event = extern "C" fn(c_uint, Handle);
const NO_REGISTERS: c_int = 0;

extern "C" {
    fn qemu_plugin_register_vcpu_tb_trans_cb(id: u64, cb: extern "C" fn(u64, Handle));
    fn qemu_plugin_tb_n_insns(tb: Handle) -> usize;
    fn qemu_plugin_tb_get_insn(tb: Handle, index: usize) -> Handle;
    fn qemu_plugin_insn_vaddr(instruction: Handle) -> u64;
    fn qemu_plugin_tb_vaddr(tb: Handle) -> u64;
    fn qemu_plugin_register_vcpu_tb_exec_cb(tb: Handle, cb: Event, flags: c_int, data: Handle);
    fn qemu_plugin_register_vcpu_insn_exec_cb(insn: Handle, cb: Event, flags: c_int, data: Handle);
    fn qemu_plugin_register_atexit_cb(id: u64, cb: extern "C" fn(u64, Handle), data: Handle);
}

#[derive(Default)]
struct History {
    stack: Vec<usize>,
    next: Option<(usize, Option<usize>)>,
    counts: HashMap<(usize, usize), u64>,
    peak: usize,
    calls: u64,
    errors: u64,
}

impl History {
    fn depart(&mut self, pc: usize, action: Action) {
        if self.next.is_some() {
            self.errors += 1;
        }
        let expected = match action {
            Action::Call(resume) => {
                self.calls += 1;
                self.stack.push(resume);
                self.peak = self.peak.max(self.stack.len());
                None
            }
            Action::Jump => None,
            Action::Return => {
                let addr = self.stack.pop();
                if addr.is_none() {
                    self.errors += 1;
                }
                addr
            }
        };
        self.next = Some((pc, expected));
    }
    fn arrive(&mut self, pc: usize) {
        let (source, expected) = self.next.take().unwrap();
        if expected.is_some_and(|addr| addr != pc) {
            self.errors += 1;
        }
        *self.counts.entry((source, pc)).or_default() += 1;
    }
}

#[derive(Clone, Copy)]
enum Action {
    Call(usize),
    Jump,
    Return,
}
#[derive(Default)]
struct Lane {
    // Unrelated translation blocks acquire neither a lock nor a history.
    pending: AtomicBool,
    events: Mutex<History>,
}
struct Observer {
    sites: HashMap<usize, Action>,
    lanes: Vec<Lane>,
    out: std::path::PathBuf,
}
static OBSERVER: OnceLock<Observer> = OnceLock::new();

extern "C" fn depart(cpu: c_uint, site: Handle) {
    let program = OBSERVER.get().unwrap();
    let lane = &program.lanes[cpu as usize];
    let pc = site as usize;
    lane.events.lock().unwrap().depart(pc, program.sites[&pc]);
    lane.pending.store(true, Ordering::Release);
}
extern "C" fn arrive(cpu: c_uint, target: Handle) {
    let lane = &OBSERVER.get().unwrap().lanes[cpu as usize];
    if lane.pending.load(Ordering::Acquire) {
        lane.events.lock().unwrap().arrive(target as usize);
        lane.pending.store(false, Ordering::Release);
    }
}
extern "C" fn translate(_: u64, tb: Handle) {
    let program = OBSERVER.get().unwrap();
    // QEMU translation objects are valid only inside this callback.
    // Only the numeric guest PC crosses the callback boundary.
    unsafe {
        let target = usize::try_from(qemu_plugin_tb_vaddr(tb)).unwrap();
        qemu_plugin_register_vcpu_tb_exec_cb(tb, arrive, NO_REGISTERS, target as Handle);
        for i in 0..qemu_plugin_tb_n_insns(tb) {
            let insn = qemu_plugin_tb_get_insn(tb, i);
            let pc = usize::try_from(qemu_plugin_insn_vaddr(insn)).unwrap();
            if program.sites.contains_key(&pc) {
                qemu_plugin_register_vcpu_insn_exec_cb(insn, depart, NO_REGISTERS, pc as Handle);
            }
        }
    }
}

extern "C" fn finish(_: u64, _: Handle) {
    let program = OBSERVER.get().unwrap();
    let mut out = BufWriter::new(
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&program.out)
            .unwrap(),
    );
    for (cpu, lane) in program.lanes.iter().enumerate() {
        let state = lane.events.lock().unwrap();
        writeln!(
            out,
            "lane {cpu} {} {} {} {}",
            state.calls,
            state.peak,
            state.errors,
            usize::from(state.next.is_some())
        )
        .unwrap();
        for resume in &state.stack {
            writeln!(out, "open {resume}").unwrap();
        }
        let mut edges: Vec<_> = state.counts.iter().collect();
        edges.sort_unstable();
        for ((a, b), n) in edges {
            writeln!(out, "edge {a} {b} {n}").unwrap();
        }
    }
    writeln!(out, "done").unwrap();
    out.flush().unwrap();
}

#[no_mangle]
pub unsafe extern "C" fn qemu_plugin_install(
    id: u64,
    info: *const Info,
    _: c_int,
    _: Handle,
) -> c_int {
    let info = &*info;
    if !info.system || info.maximum < info.initial || info.initial <= 0 {
        return -1;
    }
    let mut sites = HashMap::new();
    let data = read_to_string(std::env::var_os("PRISM_CONTROL_SITES").unwrap()).unwrap();
    for line in data.lines() {
        let mut fields = line.split_whitespace();
        let site = fields.next().unwrap().parse().unwrap();
        let action = match fields.next() {
            Some("call") => Action::Call(fields.next().unwrap().parse().unwrap()),
            Some("jump") => Action::Jump,
            Some("return") => Action::Return,
            _ => return -1,
        };
        if fields.next().is_some() || sites.insert(site, action).is_some() {
            return -1;
        }
    }
    if sites.is_empty() {
        return -1;
    }
    let lanes = (0..info.maximum).map(|_| Lane::default()).collect();
    let out = std::env::var_os("PRISM_CONTROL_REPORT").unwrap().into();
    if OBSERVER.set(Observer { sites, lanes, out }).is_err() {
        return -1;
    }
    qemu_plugin_register_vcpu_tb_trans_cb(id, translate);
    qemu_plugin_register_atexit_cb(id, finish, std::ptr::null_mut());
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nested_recursion_and_tail_transfer() {
        let mut h = History::default();
        for _ in 0..2 {
            h.depart(12, Action::Call(16));
            h.arrive(8);
        }
        h.depart(8, Action::Jump);
        h.arrive(24);
        h.depart(24, Action::Return);
        h.arrive(16);
        h.depart(16, Action::Return);
        h.arrive(16);
        assert!(h.stack.is_empty() && h.next.is_none());
        assert_eq!((h.errors, h.peak, h.calls, h.counts[&(12, 8)]), (0, 2, 2, 2));
    }

    #[test]
    fn reordered_returns_with_conserved_totals() {
        let mut h = History::default();
        for offset in [4, 8] {
            h.depart(offset, Action::Call(offset + 4));
            h.arrive(24);
        }
        for offset in [4, 8] {
            h.depart(24, Action::Return);
            h.arrive(offset + 4);
        }
        assert_eq!(h.errors, 2);
    }

    #[test]
    fn unpaired_callbacks_and_foreign_return() {
        let mut a = History::default();
        let mut b = History::default();
        a.depart(4, Action::Call(8));
        b.depart(12, Action::Return);
        b.arrive(8);
        assert_eq!(b.errors, 1);
        assert!(a.next.is_some());
        a.depart(12, Action::Return);
        assert_eq!(a.errors, 1);
    }
}
