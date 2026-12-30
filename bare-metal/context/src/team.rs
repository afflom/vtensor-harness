// Scoped work sharing. Only the boot CPU owns the allocator, VirtIO and
// conversation state. Other CPUs execute allocation-free borrowed kernels.
use core::ops::Range;

#[cfg(target_os = "linux")]
pub fn width() -> usize {
    1
}
#[cfg(target_os = "linux")]
pub fn run(n: usize, body: impl Fn(usize, Range<usize>) + Sync) {
    if n != 0 {
        body(0, 0..n);
    }
}
#[cfg(target_os = "linux")]
pub fn during(n: usize, body: impl Fn(usize, Range<usize>) + Sync, owner: impl FnOnce()) {
    owner();
    run(n, body);
}
#[cfg(target_os = "none")]
pub use smp::*;
#[cfg(target_os = "none")]
mod smp {
    use super::*;
    use alloc::{boxed::Box, vec::Vec};
    use core::{
        arch::{asm, global_asm},
        hint::spin_loop,
        ptr,
        sync::atomic::{AtomicBool, AtomicPtr, AtomicUsize, Ordering::*},
    };

    global_asm!(
        r#"
        .section .text.boot,"ax"
        .global prism_worker_boot
        prism_worker_boot:
            ldr x1, [x0]
            mov sp,x1
            mov x1,#(3<<20)
            msr cpacr_el1,x1
            isb
            bl prism_worker
    "#
    );
    extern "C" {
        fn prism_worker_boot();
        static __stack_top: u8;
        static __bss_end: u8;
    }
    #[repr(C, align(128))]
    struct Lane {
        stack: usize,
        affinity: usize,
        redist: usize,
        index: usize,
        running: AtomicBool,
        job: AtomicPtr<Job>,
        done: AtomicUsize,
    }
    static LANES: AtomicPtr<Lane> = AtomicPtr::new(ptr::null_mut());
    static WIDTH: AtomicUsize = AtomicUsize::new(0);
    // The available width is a physical capability. The engaged prefix grows
    // only when a submitted operation actually exposes independent work.
    static ENGAGED: AtomicUsize = AtomicUsize::new(1);
    // Only the owner writes the request high water mark. ENGAGED lasts
    // across requests. A parked CPU holds no pointer into an earlier job.
    static REQUESTED: AtomicUsize = AtomicUsize::new(1);
    static DISPATCH: AtomicBool = AtomicBool::new(false);
    pub fn owner() -> bool {
        let mpidr: usize;
        unsafe {
            asm!("mrs {}, mpidr_el1",out(reg) mpidr,options(nomem,nostack,preserves_flags));
        }
        // MPIDR_EL1 Aff3, Aff2, Aff1, Aff0. The verified primary affinity is zero.
        mpidr & 0xff00_ffffff == 0
    }
    static ACTIVE: AtomicBool = AtomicBool::new(false);
    struct Job {
        context: *const (),
        invoke: unsafe fn(*const (), usize, Range<usize>),
        next: AtomicUsize,
        n: usize,
        width: usize,
    }
    // A borrowed job can finish before the owner joins. Only ring the
    // owner's doorbell if it has committed to sleeping on this exact lane.
    const BUSY: *mut Job = ptr::dangling_mut();
    const WAITING: *mut Job = ptr::without_provenance_mut(1);
    impl Job {
        fn drain(&self, lane: usize) {
            let mut start = self.next.load(Relaxed);
            while start < self.n {
                // Guided partitioning adapts to preemption. Only the owner of
                // a successful claim may write the corresponding output rows.
                let end = start + (self.n - start).div_ceil(self.width);
                match self
                    .next
                    .compare_exchange_weak(start, end, Relaxed, Relaxed)
                {
                    Ok(_) => {
                        unsafe { (self.invoke)(self.context, lane, start..end) }
                        start = self.next.load(Relaxed);
                    }
                    Err(next) => start = next,
                }
            }
        }
    }
    fn lanes() -> &'static [Lane] {
        // The boot CPU publishes this immutable, permanent array once.
        unsafe { core::slice::from_raw_parts(LANES.load(Acquire), width()) }
    }
    pub fn width() -> usize {
        WIDTH.load(Acquire)
    }
    pub fn init(ids: &[usize], stack_bytes: usize) {
        assert!(!ids.is_empty() && ids[0] == 0 && ids.windows(2).all(|x| x[0] < x[1]));
        let top = ptr::addr_of!(__stack_top) as usize;
        let bottom = ptr::addr_of!(__bss_end) as usize;
        let span = ((top - bottom) / ids.len()) & !15;
        assert!(
            stack_bytes != 0 && span >= stack_bytes,
            "insufficient stack memory"
        );
        let table: Vec<_> = ids
            .iter()
            .enumerate()
            .map(|(i, &affinity)| Lane {
                stack: top - i * span,
                affinity,
                redist: crate::irq::redistributor(affinity),
                index: i,
                running: AtomicBool::new(false),
                job: AtomicPtr::new(ptr::null_mut()),
                done: AtomicUsize::new(0),
            })
            .collect();
        assert!(LANES.load(Relaxed).is_null());
        LANES.store(Box::leak(table.into_boxed_slice()).as_mut_ptr(), Release);
        WIDTH.store(ids.len(), Release);
        report!("TEAM cpus {} stack_bytes {}", ids.len(), span);
    }
    // PSCI 1.0 via the QEMU virt HVC conduit.
    unsafe fn psci(id: usize, a: usize, b: usize, c: usize) -> usize {
        let ret;
        asm!("hvc #0",inlateout("x0") id=>ret,in("x1")a,in("x2")b,in("x3")c,
             clobber_abi("C"),options(nostack));
        ret
    }
    pub fn start() {
        assert!(owner() && !ACTIVE.swap(true, AcqRel));
    }
    fn engage(count: usize) {
        if count <= REQUESTED.load(Relaxed) {
            return;
        }
        REQUESTED.store(count, Relaxed);
        let prev = ENGAGED.load(Relaxed);
        if count <= prev {
            return;
        }
        for lane in &lanes()[prev..count] {
            unsafe {
                asm!("dsb sy", options(nostack));
                assert_eq!(
                    psci(
                        0xc4000003,
                        lane.affinity,
                        prism_worker_boot as *const () as usize,
                        ptr::from_ref(lane) as usize
                    ),
                    0,
                    "CPU_ON"
                );
            }
        }
        for lane in &lanes()[prev..count] {
            while !lane.running.load(Acquire) {
                spin_loop();
            }
        }
        ENGAGED.store(count, Relaxed);
    }
    pub fn settle() {
        assert!(owner() && ACTIVE.load(Acquire) && !DISPATCH.load(Relaxed));
        let count = REQUESTED.swap(1, Relaxed);
        let mut batches = 0;
        for lane in &lanes()[1..count] {
            assert!(lane.job.load(Acquire).is_null());
            batches += lane.done.swap(0, Relaxed);
        }
        report!(
            "TEAM joined {} worker_batches {} available {}",
            count,
            batches,
            width()
        );
    }
    pub fn stop() {
        assert!(owner() && !DISPATCH.load(Relaxed) && ACTIVE.swap(false, AcqRel));
        let count = ENGAGED.swap(1, Relaxed);
        for lane in &lanes()[1..count] {
            crate::irq::notify(lane.redist);
        }
        for lane in &lanes()[1..count] {
            while lane.running.load(Acquire) {
                spin_loop();
            }
            loop {
                let state = unsafe { psci(0xc4000004, lane.affinity, 0, 0) };
                if state == 1 {
                    break;
                }
                assert!(state == 0 || state == 2, "AFFINITY_INFO");
            }
        }
        report!("TEAM offline {}", count - 1);
    }
    #[no_mangle]
    unsafe extern "C" fn prism_worker(lane: &'static Lane) -> ! {
        crate::irq::cpu(lane.redist);
        lane.running.store(true, Release);
        while ACTIVE.load(Acquire) {
            let p = lane.job.load(Acquire);
            if !p.is_null() {
                // BUSY holds the caller's borrow until the release below.
                if let Ok(current) = lane.job.compare_exchange(p, BUSY, AcqRel, Acquire) {
                    (*current).drain(lane.index);
                    lane.done.fetch_add(1, Relaxed);
                    if lane.job.swap(ptr::null_mut(), AcqRel) == WAITING {
                        crate::irq::notify(lanes()[0].redist);
                    }
                }
            } else {
                crate::irq::park();
            }
        }
        lane.running.store(false, Release);
        psci(0x84000002, 0, 0, 0);
        panic!("CPU_OFF returned")
    }
    pub fn run<F: Fn(usize, Range<usize>) + Sync>(n: usize, body: F) {
        during(n, body, || {});
    }
    // Workers only see the immutable job input. The owner can use the
    // block queue while they run. A worker can ring the owner only after
    // the owner has finished I/O and installed WAITING during the join.
    pub fn during<F: Fn(usize, Range<usize>) + Sync>(n: usize, body: F, transfer: impl FnOnce()) {
        if n == 0 {
            transfer();
            return;
        }
        assert!(owner() && ACTIVE.load(Acquire));
        let count = n.min(width());
        if count == 1 {
            transfer();
            body(0, 0..n);
            return;
        }
        assert!(!DISPATCH.swap(true, Relaxed), "nested parallel dispatch");
        engage(count);
        unsafe fn call<F: Fn(usize, Range<usize>)>(p: *const (), i: usize, r: Range<usize>) {
            (&*p.cast::<F>())(i, r);
        }
        let job = Job {
            context: ptr::from_ref(&body).cast(),
            invoke: call::<F>,
            next: AtomicUsize::new(0),
            n,
            width: count,
        };
        let p = ptr::from_ref(&job).cast_mut();
        let workers = &lanes()[1..count];
        for lane in workers {
            lane.job.store(p, Release);
        }
        for lane in workers {
            crate::irq::notify(lane.redist);
        }
        transfer();
        job.drain(0);
        for lane in workers {
            // Withdraw unclaimed offers. Always join an in-flight borrower.
            if lane
                .job
                .compare_exchange(p, ptr::null_mut(), AcqRel, Acquire)
                == Err(BUSY)
                && lane
                    .job
                    .compare_exchange(BUSY, WAITING, AcqRel, Acquire)
                    .is_ok()
            {
                crate::irq::park();
                assert!(lane.job.load(Acquire).is_null());
            }
        }
        DISPATCH.store(false, Relaxed);
    }
}

// Scoped counterpart to run for disjoint, pre-borrowed numerical tasks.
// A task can own non-Sync data. Only its assigned lane can access it.
pub fn each_mut<T: Send>(items: &mut [T], apply: impl Fn(&mut T) + Sync) {
    struct Span<T>(*mut T);
    // SAFETY: the span stays private to the synchronous call below. The
    // scheduler gives disjoint subranges to each invocation, including
    // work taken by the owner. No mutable reference escapes apply.
    unsafe impl<T: Send> Sync for Span<T> {}
    impl<T> Span<T> {
        unsafe fn apply(&self, part: Range<usize>, f: &impl Fn(&mut T)) {
            for i in part {
                f(unsafe { &mut *self.0.add(i) });
            }
        }
    }
    let span = Span(items.as_mut_ptr());
    run(items.len(), |_, part| {
        // SAFETY: every issued index is in bounds, claimed once, and
        // the owner joins all borrowers before returning from run.
        unsafe { span.apply(part, &apply) }
    });
}
