//! Explicit file-backed CPU provider for the same model disk.
use super::*;
use std::fs::File;
use std::os::unix::fs::FileExt;
use std::sync::OnceLock;
static VOLUME: OnceLock<File> = OnceLock::new();
thread_local! {
    static MEMORY: std::cell::RefCell<Box<[u8]>> = std::cell::RefCell::new(Box::default());
}
pub fn open(path: &std::path::Path, capacity: usize) {
    let disk = File::open(path).expect("cannot open model volume");
    let mut header = vec![0u8; chat_binding::HEADER];
    disk.read_exact_at(&mut header, 0)
        .expect("truncated boot image");
    assert_eq!(
        &Sha256::digest(header)[..],
        &chat_binding::VOLUME,
        "model volume mismatch"
    );
    BASE.store(chat_binding::HEADER, Ordering::Relaxed);
    assert_eq!(disk.metadata().unwrap().len(), disk_size(0) as u64);
    VOLUME.set(disk).unwrap();
    MEMORY.with(|m| {
        *m.borrow_mut() =
            vec![0; (capacity / PAGE).min(DIGESTS.len() / 32) * PAGE].into_boxed_slice()
    });
}
pub struct Drive(Option<File>);
impl Drive {
    pub fn new(index: usize) -> Self {
        match index {
            0 => Self(None),
            1 => {
                use std::os::unix::fs::OpenOptionsExt;
                let p = std::env::temp_dir().join(format!("prism-context-{}", std::process::id()));
                let f = std::fs::OpenOptions::new()
                    .create_new(true)
                    .read(true)
                    .write(true)
                    .mode(0o600)
                    .open(&p)
                    .unwrap();
                std::fs::remove_file(p).unwrap();
                Self(Some(f))
            }
            _ => unreachable!(),
        }
    }
    pub fn max_read(&self) -> usize {
        isize::MAX as usize
    }
    pub fn capacity(&self) -> usize {
        usize::MAX
    }
    pub fn write(&mut self, offset: usize, buf: &mut [u8]) {
        self.0
            .as_ref()
            .unwrap()
            .write_all_at(buf, offset as u64)
            .unwrap()
    }
    pub fn read(&mut self, offset: usize, buf: &mut [u8]) {
        self.0
            .as_ref()
            .unwrap_or_else(|| VOLUME.get().unwrap())
            .read_exact_at(buf, offset as u64)
            .expect("coefficient read failed")
    }
}
pub fn page_capacity(bytes: usize) -> usize {
    assert_eq!(bytes, PAGE);
    MEMORY.with(|m| m.borrow().len() / PAGE)
}
pub fn ticks() -> u64 {
    static CLOCK: OnceLock<std::time::Instant> = OnceLock::new();
    CLOCK
        .get_or_init(std::time::Instant::now)
        .elapsed()
        .as_nanos() as u64
}

// Same descending slot convention as the AArch64 physical arena.
pub unsafe fn extent(
    drive: &mut Drive,
    slot: usize,
    count: usize,
    read: Option<usize>,
    call: impl FnOnce(&[u8]),
) {
    MEMORY.with(|m| {
        let mut memory = m.borrow_mut();
        let start = memory.len() - (slot + 1) * PAGE;
        let range = &mut memory[start..][..count * PAGE];
        if let Some(offset) = read {
            drive.read(offset, range);
        }
        call(range);
    });
}
