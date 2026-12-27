//! A source job may wait for storage and also be preempted. Attribute
//! off-CPU worker time only to intervals containing at least one major
//! fault. Count once per job even when several pages fault together.
use super::{require_tensor, Result};
use std::mem::MaybeUninit;

pub(super) fn faults() -> Result<libc::c_long> {
    let mut usage = MaybeUninit::<libc::rusage>::uninit();
    // SAFETY: getrusage initializes the local object on success.
    let rc = unsafe { libc::getrusage(libc::RUSAGE_THREAD, usage.as_mut_ptr()) };
    require_tensor(rc == 0)?;
    Ok(unsafe { usage.assume_init() }.ru_majflt)
}
