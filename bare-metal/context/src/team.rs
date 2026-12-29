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
        index: usize,
        running: AtomicBool,
        job: AtomicPtr<Job>,
        done: AtomicUsize,
    }
    static LANES: AtomicPtr<Lane> = AtomicPtr::new(ptr::null_mut());
    static WIDTH: AtomicUsize = AtomicUsize::new(0);
    static ACTIVE: AtomicBool = AtomicBool::new(false);
    struct Job {
        context: *const (),
        invoke: unsafe fn(*const (), usize, Range<usize>),
        next: AtomicUsize,
        n: usize,
        width: usize,
    }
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
    pub fn init(ids: &[usize]) {
        assert!(!ids.is_empty() && ids[0] == 0 && ids.windows(2).all(|x| x[0] < x[1]));
        let top = ptr::addr_of!(__stack_top) as usize;
        let bottom = ptr::addr_of!(__bss_end) as usize;
        let span = ((top - bottom) / ids.len()) & !15;
        assert!(span >= crate::PAGE, "insufficient stack memory");
        let table: Vec<_> = ids
            .iter()
            .enumerate()
            .map(|(i, &affinity)| Lane {
                stack: top - i * span,
                affinity,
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
        assert!(!ACTIVE.swap(true, AcqRel));
        for lane in &lanes()[1..] {
            lane.done.store(0, Relaxed);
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
        for lane in &lanes()[1..] {
            while !lane.running.load(Acquire) {
                spin_loop();
            }
        }
    }
    pub fn stop() {
        ACTIVE.store(false, Release);
        for lane in &lanes()[1..] {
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
        report!(
            "TEAM joined {} worker_batches {}",
            width(),
            lanes()[1..]
                .iter()
                .map(|l| l.done.load(Relaxed))
                .sum::<usize>()
        );
    }
    #[no_mangle]
    unsafe extern "C" fn prism_worker(lane: &'static Lane) -> ! {
        lane.running.store(true, Release);
        while ACTIVE.load(Acquire) {
            let p = lane.job.load(Acquire);
            if !p.is_null() {
                // BUSY holds the caller's borrow until the release below.
                if let Ok(current) =
                    lane.job
                        .compare_exchange(p, ptr::dangling_mut(), AcqRel, Acquire)
                {
                    (*current).drain(lane.index);
                    lane.done.fetch_add(1, Relaxed);
                    lane.job.store(ptr::null_mut(), Release);
                }
            } else {
                spin_loop();
            }
        }
        lane.running.store(false, Release);
        psci(0x84000002, 0, 0, 0);
        panic!("CPU_OFF returned")
    }
    pub fn run<F: Fn(usize, Range<usize>) + Sync>(n: usize, body: F) {
        if n == 0 {
            return;
        }
        let count = n.min(width());
        if count == 1 {
            body(0, 0..n);
            return;
        }
        assert!(ACTIVE.load(Acquire));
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
        job.drain(0);
        for lane in workers {
            // Withdraw unclaimed offers. Always join an in-flight borrower.
            if lane
                .job
                .compare_exchange(p, ptr::null_mut(), AcqRel, Acquire)
                .is_err()
            {
                while !lane.job.load(Acquire).is_null() {
                    spin_loop();
                }
            }
        }
    }
}
