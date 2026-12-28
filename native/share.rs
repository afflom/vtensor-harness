//! A worker has one private team, with a revocable grant from its parent.
//! The control channel carries only a positive width. A reduction waits
//! for the final join. An increase is available to the next operation.
use std::io::{self, Read, Write};
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{OnceLock, RwLock, RwLockReadGuard};
use std::thread::JoinHandle;

static WIDTH: RwLock<AtomicUsize> = RwLock::new(AtomicUsize::new(usize::MAX));
static CHANNEL: OnceLock<Result<Channel, ()>> = OnceLock::new();
struct Channel {
    socket: UnixStream,
    listener: std::sync::Mutex<Option<JoinHandle<()>>>,
}

fn listen(mut socket: UnixStream, grant: &RwLock<AtomicUsize>) -> io::Result<()> {
    loop {
        let mut word = [0; size_of::<u32>()];
        socket.read_exact(&mut word)?;
        let next = u32::from_le_bytes(word) as usize;
        if next == 0 {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        // The controller is the only writer. Increasing the grant cannot
        // displace another worker. An existing reader keeps its own width.
        // Reductions require exclusive access before acknowledging release.
        let current = grant.read().map_err(|_| io::ErrorKind::InvalidData)?;
        if next >= current.load(Ordering::Acquire) {
            current.store(next, Ordering::Release);
        } else {
            drop(current);
            grant
                .write()
                .map_err(|_| io::ErrorKind::InvalidData)?
                .store(next, Ordering::Release);
        }
        socket.write_all(&word)?;
    }
}

extern "C" fn close() {
    if let Some(Ok(channel)) = CHANNEL.get() {
        let _ = channel.socket.shutdown(std::net::Shutdown::Both);
        if let Ok(mut thread) = channel.listener.lock() {
            if let Some(handle) = thread.take() {
                let _ = handle.join();
            }
        }
    }
}

fn connect(path: std::ffi::OsString) -> io::Result<Channel> {
    let socket = UnixStream::connect(path)?;
    let reader = socket.try_clone()?;
    // SAFETY: glibc associates this callback with this shared library.
    // Stop the control reader before the library is unloaded.
    if unsafe { libc::atexit(close) } != 0 {
        return Err(io::ErrorKind::Other.into());
    }
    let listener = std::thread::Builder::new()
        .name("Prism grant".into())
        .spawn(move || {
            let _ = listen(reader, &WIDTH);
            if let Ok(grant) = WIDTH.write() {
                grant.store(0, Ordering::Release);
            }
        })?;
    Ok(Channel {
        socket,
        listener: std::sync::Mutex::new(Some(listener)),
    })
}

pub(super) fn bind() -> bool {
    // A standalone GGML embedder owns its private pool. The native service
    // always supplies a channel and must successfully bind that channel.
    let Some(path) = std::env::var_os("PRISM_TEAM_SOCKET") else {
        return true;
    };
    CHANNEL
        .get_or_init(|| connect(path).map_err(|_| ()))
        .is_ok()
}

pub(super) fn borrow() -> Option<(RwLockReadGuard<'static, AtomicUsize>, usize)> {
    let lease = WIDTH.read().ok()?;
    let width = lease.load(Ordering::Acquire);
    (width != 0).then_some((lease, width))
}
