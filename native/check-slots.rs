use std::sync::{
    atomic::{AtomicBool, AtomicU32, Ordering},
    Arc,
};
use std::thread::{self, JoinHandle};
#[derive(Clone, Copy, Debug)]
enum BackendError {
    InvalidTensor,
}
include!("slots.rs");
fn main() {
    let mut workers: Vec<Worker> = vec![];
    let count = LANES * 2 + 1;
    for index in 0..count {
        let bit = 1u32 << (index % LANES);
        let ready = if bit == 1 {
            Arc::new(Ready::default())
        } else {
            Arc::clone(&workers[index - 1].slot.ready)
        };
        let slot = Arc::new(Slot {
            ready,
            bit,
            state: AtomicU32::new(IDLE),
            job: std::cell::UnsafeCell::new(None),
            result: std::cell::UnsafeCell::new((Ok(()), None)),
        });
        let lane = slot.clone();
        let thread = thread::spawn(move || lane.work(index, &AtomicBool::new(false)));
        workers.push(Worker {
            slot,
            thread: Some(thread),
        });
    }
    let mut v = vec![0usize; count];
    for n in 1..=4096 {
        let k = n % (count + 1);
        let mut b = Batch(&workers, 0, false);
        for (i, val) in v.iter_mut().take(k).enumerate() {
            workers[i].slot.submit(Job {
                run: |t, i, p, _| {
                    unsafe { *(p as *mut usize) = t + i };
                    Ok(())
                },
                function: n,
                first: i,
                values: val as *mut _ as usize,
                count: 1,
            });
            b.1 += 1;
        }
        if n % 3 != 0 {
            b.publish();
            b.join().0.unwrap();
        }
        drop(b);
        for (i, r) in v.iter().take(k).enumerate() {
            assert_eq!(*r, n + i);
        }
    }
    println!("4096 scoped batches across {count} workers matched.");
}
