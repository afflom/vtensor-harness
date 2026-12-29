extern crate alloc;
mod origin;
use core::sync::atomic::{AtomicUsize, Ordering};
use sha2::{Digest, Sha256};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
type V = Vec<f32>;
static TRACE: core::sync::atomic::AtomicBool = core::sync::atomic::AtomicBool::new(false);
macro_rules! report {($($x:tt)*)=>{{if TRACE.load(Ordering::Relaxed){eprintln!($($x)*);}}}}
#[path = "host_rows.rs"]
mod packed;
#[path = "host.rs"]
mod virt;
include!("common.rs");

fn main() -> Result<(), Box<dyn std::error::Error>> {
    use lifecycle::{Event, State};
    let mut image = std::env::current_exe()?.with_file_name("prism.img");
    let mut ram = None;
    let mut tokens = None;
    let mut raw = false;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--image" => image = PathBuf::from(args.next().ok_or("missing image")?),
            "--ram" => ram = Some(args.next().ok_or("missing MiB")?.parse::<usize>()?),
            "--tokens" => {
                tokens = Some(args.next().ok_or("missing token limit")?.parse::<usize>()?)
            }
            "--raw" => raw = true,
            "--trace" => TRACE.store(true, Ordering::Relaxed),
            "--help" => {
                println!("prism-chat [--image FILE] [--ram CACHE_MiB] [--tokens MAX] [--trace] [--raw]\nOne message per line. /new clears the conversation. /quit exits. Default generation stops at the model stop token or context boundary.");
                return Ok(());
            }
            _ => return Err(format!("unknown argument {arg}").into()),
        }
    }
    let bytes = match ram {
        Some(mib) => mib.checked_mul(1 << 20).ok_or("invalid capacity")?,
        None => {
            std::fs::read_to_string("/proc/meminfo")?
                .lines()
                .find_map(|s| s.strip_prefix("MemAvailable:"))
                .ok_or("no available RAM measurement")?
                .split_whitespace()
                .next()
                .unwrap()
                .parse::<usize>()?
                * 1024
        }
    };
    if tokens == Some(0) {
        return Err("positive token limit required".into());
    }
    virt::open(&image, bytes);
    let mut db = Store::new();
    let mut life = State::default();
    life.step(Event::Bind).unwrap();
    let prefix = if raw {
        Vec::new()
    } else {
        let data = std::fs::read(image.with_file_name("prism-prefix.bin"))?;
        if data.len() != origin::SIZE {
            return Err("invalid system state".into());
        }
        data
    };
    let reset = || {
        if raw {
            chat::Chat::new()
        } else {
            chat::Chat::resume(&prefix, &origin::DIGEST)
        }
    };
    let mut session = reset();
    eprintln!(
        "Prism  •  {}  •  /new to reset, /quit to exit",
        if raw { "raw" } else { "chat" }
    );
    report!(
        "ADMITTED {} PLAN {} pages {}",
        blake3::Hash::from_bytes(resident::identity()).to_hex(),
        PLAN,
        db.capacity()
    );
    let mut out = io::stdout().lock();
    let interactive = std::io::IsTerminal::is_terminal(&io::stdin());
    let mut lines = io::stdin().lock().lines();
    loop {
        if interactive {
            eprint!("\nYou > ");
            io::stderr().flush()?;
        }
        let Some(line) = lines.next() else { break };
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        if line == "/quit" {
            break;
        }
        if line == "/new" {
            session = reset();
            eprintln!("New conversation.");
            continue;
        }
        if interactive {
            eprint!("Prism > ");
        }
        let begin = ticks();
        db.request += 1;
        db.receipt = Default::default();
        db.totals.set([0; 3]);
        life.step(Event::Open).unwrap();
        let mut first = None;
        let emit = |piece: &[u8]| {
            first.get_or_insert_with(ticks);
            out.write_all(piece)
                .and_then(|_| out.flush())
                .expect("chat output");
        };
        let result = if raw {
            let ids = lex::encode(&line);
            match CONTEXT.checked_sub(ids.len()) {
                Some(n) if tokens.is_none_or(|t| t <= n + 1) => {
                    let last = decode::Sequence::new().infer(
                        &mut db,
                        &ids,
                        tokens.unwrap_or(n + 1),
                        &mut life,
                        emit,
                    );
                    Ok((0, ids.len(), last.is_none()))
                }
                _ => Err("context exhausted"),
            }
        } else {
            session.ask(&mut db, &mut life, &line, tokens, emit)
        };
        life.step(Event::Finish).unwrap();
        life.step(Event::Idle).unwrap();
        out.write_all(b"\n")?;
        out.flush()?;
        match result {
            Ok((prior, n, stop)) => {
                let r = &db.receipt;
                report!("CONTRACTIONS demands {} distinct {} streams {} unshared_bytes {} streamed_bytes {} fills {} distinct_pages {}",r.demands,r.consumers,r.projections,r.required_bytes,r.streamed_bytes,r.fills,r.distinct);
                db.report_extents();
                report!("SHARING evaluated {} prepared {} avoided {} borrowed_bytes {} stitched_bytes {}", r.blocks,r.prepared,r.blocks-r.prepared,r.streamed_bytes-r.stitched,r.stitched);
                eprintln!("{}   {} new input tokens, {} positions reused, {:.2}s to first text, {:.2}s total",if stop{"end"}else{"length"},n,prior,(first.unwrap_or_else(ticks)-begin) as f64/resident::frequency() as f64,(ticks()-begin) as f64/resident::frequency() as f64);
                report!(
                    "SETTLED {} prior {} input {} stop {} fills {} logical {} blocks {} state {:?}",
                    db.request,
                    prior,
                    n,
                    stop,
                    r.fills,
                    r.bytes,
                    r.blocks,
                    life
                );
            }
            Err(reason) => eprintln!("Rejected: {reason}"),
        }
    }
    life.step(Event::Unbind).unwrap();
    report!("DONE requests {} state {:?}", db.request, life);
    Ok(())
}
