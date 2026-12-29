#![no_std]
#![no_main]
extern crate alloc;
use alloc::{vec, vec::Vec};
use core::sync::atomic::{AtomicUsize, Ordering};
use sha2::{Digest, Sha256};
type V = Vec<f32>;
macro_rules! report {($($x:tt)*)=>{{use core::fmt::Write;let _=writeln!(crate::boot::Uart,$($x)*);}}}
#[path = "../../src/boot.rs"]
mod boot;
mod origin;
mod packed;
mod virt;
include!("common.rs");
use resident::frequency;
const BOARD: (usize, usize, usize) = (
    0x09000000,
    0x44000000,
    72 + origin::SIZE + size_of::<usize>(),
);
#[panic_handler]
fn panic(info: &core::panic::PanicInfo) -> ! {
    report!("FAIL {}", info.message());
    boot::halt()
}
fn receive() -> u8 {
    unsafe {
        while core::ptr::read_volatile((BOARD.0 + 0x18) as *const u32) & (1 << 4) != 0 {
            core::hint::spin_loop()
        }
        let word = core::ptr::read_volatile(BOARD.0 as *const u32);
        assert!(word <= u8::MAX as u32, "UART receive fault");
        word as u8
    }
}
fn field() -> usize {
    usize::from_le_bytes(core::array::from_fn(|_| receive()))
}
fn run(header: &[u8]) -> ! {
    use lifecycle::{Event, State};
    let end = usize::from_le_bytes(header[..8].try_into().unwrap());
    let base = usize::from_le_bytes(header[8..16].try_into().unwrap());
    let topo = BOARD.1 + BOARD.2;
    let width = usize::from_le_bytes(header[72 + origin::SIZE..].try_into().unwrap());
    let input = topo
        .checked_add(width.checked_mul(size_of::<usize>()).unwrap())
        .unwrap();
    assert!(input < end && base > 0 && base % PAGE == 0);
    BASE.store(base, Ordering::Relaxed);
    unsafe {
        virt::init(input, end);
        // PL011 8-bit FIFO and both directions enabled.
        core::ptr::write_volatile((BOARD.0 + 0x2c) as *mut u32, 0x70);
        core::ptr::write_volatile((BOARD.0 + 0x30) as *mut u32, 0x301);
    }
    // The packed prefix has byte alignment, so read the topology as bytes.
    let cpu_bytes = unsafe { core::slice::from_raw_parts(topo as *const u8, input - topo) };
    let ids: Vec<_> = cpu_bytes
        .as_chunks::<8>()
        .0
        .iter()
        .map(|b| usize::from_le_bytes(*b))
        .collect();
    team::init(&ids);
    report!(
        "Prism {} {} tensors {} vocab {}",
        MODEL,
        ROOT,
        LINKED.len(),
        lex::count()
    );
    report!("image {} coefficients {}", PLAN, WEIGHT_BYTES);
    let mut life = State::default();
    let mut db = Store::new();
    life.step(Event::Bind).unwrap();
    report!(
        "ADMITTED {} ticks_per_second {}",
        blake3::Hash::from_bytes(resident::identity()).to_hex(),
        frequency()
    );
    let mode = usize::from_le_bytes(header[16..24].try_into().unwrap());
    let persistent = mode == 1;
    let raw = mode == 2;
    assert!(mode <= 2);
    let root = context::Address {
        offset: usize::from_le_bytes(header[24..32].try_into().unwrap()),
        digest: header[40..72].try_into().unwrap(),
    };
    let length = usize::from_le_bytes(header[32..40].try_into().unwrap());
    let fresh = || {
        if raw {
            chat::Chat {
                sequence: decode::Sequence::new(),
                pending: Vec::new(),
            }
        } else {
            chat::Chat::resume(&header[72..72 + origin::SIZE], &origin::DIGEST)
        }
    };
    let mut session = if persistent && length > 0 {
        let session = decode::restart(&mut db.archive, root, length);
        report!("RESUMED {} positions", session.sequence.history.len());
        session
    } else {
        fresh()
    };
    report!(
        "CONTEXT declared {} batch {} archive_bytes {}",
        CONTEXT,
        db.batch,
        db.archive.device_capacity()
    );
    report!("PREFIX {} positions", session.sequence.history.len());
    let mut dirty = length == 0;
    loop {
        report!("READY {:?}", life);
        let n = field();
        let tokens = field();
        if n == 0 && tokens == 0 {
            break;
        }
        if n == 0 {
            drop(session);
            session = fresh();
            db.archive.cursor = 0;
            dirty = true;
            report!("RESET");
            continue;
        }
        let mut prompt = Vec::new();
        if prompt.try_reserve_exact(n).is_err() {
            for _ in 0..n {
                receive();
            }
            report!("REJECT capacity");
            continue;
        }
        for _ in 0..n {
            prompt.push(receive())
        }
        let Ok(text) = core::str::from_utf8(&prompt) else {
            report!("REJECT utf8");
            continue;
        };
        let begin = ticks();
        team::start();
        db.request += 1;
        db.totals.set([0; 3]);
        db.receipt = Default::default();
        life.step(Event::Open).unwrap();
        let emit = |bytes: &[u8]| report!("TEXT {:?}", bytes);
        let result = if raw {
            let ids = lex::encode(text);
            db.archive.cursor = 0;
            match CONTEXT.checked_sub(ids.len()) {
                Some(left) if !ids.is_empty() && tokens <= left + 1 => {
                    let last = decode::Sequence::new().infer(
                        &mut db,
                        &ids,
                        if tokens == 0 { left + 1 } else { tokens },
                        &mut life,
                        emit,
                    );
                    Ok((0, ids.len(), last.is_none()))
                }
                _ => Err("context exhausted"),
            }
        } else {
            session.ask(
                &mut db,
                &mut life,
                text,
                (tokens != 0).then_some(tokens),
                emit,
            )
        };
        team::stop();
        dirty |= result.is_ok();
        life.step(Event::Finish).unwrap();
        life.step(Event::Idle).unwrap();
        match result {
            Err(reason) => report!("REJECT {}", reason),
            Ok((_, _, stop)) => report!("END {}", if stop { "stop" } else { "length" }),
        }
        let r = &db.receipt;
        report!("CONTRACTIONS demands {} distinct {} streams {} unshared_bytes {} streamed_bytes {} fills {} distinct_pages {}",r.demands,r.consumers,r.projections,r.required_bytes,r.streamed_bytes,r.fills,r.distinct);
        report!(
            "SHARING evaluated {} prepared {} avoided {} borrowed_bytes {} stitched_bytes {}",
            r.blocks,
            r.prepared,
            r.blocks - r.prepared,
            r.streamed_bytes - r.stitched,
            r.stitched
        );
        report!(
            "WORK rms_hyper_delta {:?} packets {} consumers {} blocks {} parameters_reused {}",
            db.totals.get(),
            r.packets,
            r.consumers,
            r.blocks,
            r.params
        );
        report!(
            "TRANSPORT logical {} fills {} same {} prior {} previous {} capacity {}",
            r.bytes,
            r.fills,
            r.same,
            r.prior,
            r.previous,
            db.capacity()
        );
        report!(
            "COVER distinct {} parameter_only {} overflow {}",
            r.distinct,
            r.covered,
            r.overflow
        );
        for (fmt, (rows, blocks, spent)) in &r.formats {
            report!(
                "FORMAT {} rows {} blocks {} ticks {}",
                fmt,
                rows,
                blocks,
                spent
            );
        }
        report!("STREAM blocks {} ticks {}", r.blocks, r.stream);
        db.report_extents();
        report!(
            "TIME ticks {} io {} verify {}",
            ticks() - begin,
            r.io,
            r.verify
        );
        report!("SETTLED {} {:?}", db.request, life);
    }
    if persistent && dirty {
        let (addr, len) = decode::checkpoint(&mut session, &mut db.archive);
        report!(
            "CHECKPOINT {} {} {}",
            addr.offset,
            len,
            blake3::Hash::from_bytes(addr.digest).to_hex()
        );
    }
    let stats = &db.archive.stats;
    report!(
        "HISTORY reads {} writes {} received {} sent {} end {}",
        stats.reads,
        stats.writes,
        stats.received,
        stats.sent,
        db.archive.cursor
    );
    life.step(Event::Unbind).unwrap();
    report!("DONE requests {} state {:?}", db.request, life);
    boot::halt()
}
