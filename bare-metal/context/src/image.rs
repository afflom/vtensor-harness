#![no_std]
#![no_main]
extern crate alloc;
use alloc::{vec, vec::Vec};
use core::sync::atomic::{AtomicUsize, Ordering};
use sha2::{Digest, Sha256};
type V = Vec<f32>;
#[path = "../.local/system/platform.rs"]
mod platform;
include!("runtime.rs");
mod mapping;
mod origin;
mod packed;
mod virt;
include!("common.rs");
use resident::frequency;

struct App {
    db: Store,
    session: chat::Chat,
    raw: bool,
    persistent: bool,
    dirty: bool,
    prefix: &'static [u8],
}
fn fresh(raw: bool, prefix: &[u8]) -> chat::Chat {
    if raw {
        chat::Chat {
            sequence: decode::Sequence::new(),
            pending: Vec::new(),
        }
    } else {
        chat::Chat::resume(prefix, &origin::DIGEST)
    }
}

// The decoder has returned, all pins have ended, and the boot core owns
// the directory. A transient transfer lease expires with the request.
fn release_workspace(db: &mut Store) {
    let before = db.capacity();
    let released = heap::pending();
    if released != 0 || db.arena.workspace() != 0 {
        db.arena.revoke_tail();
        // SAFETY: no leases remain, and stale slot identities are gone.
        unsafe { heap::settle() };
    }
    report!("PARTITION live_occupied_peakLive_peakOccupied_peakExtent_grants_visits_refused {:?}", heap::metrics());
    report!(
        "OWNERSHIP heap_pages_returned {} capacity_before {} capacity_after {}",
        released,
        before,
        db.capacity()
    );
}

impl Model for App {
    const CONFIG_BYTES: usize = 4 * WORD + 32;
    const STACK_BYTES: usize = PAGE;
    fn bind(header: &'static [u8], prefix: &'static [u8]) -> Self {
        let base = usize::from_le_bytes(header[..WORD].try_into().unwrap());
        assert!(base > 0 && base % PAGE == 0);
        BASE.store(base, Ordering::Relaxed);
        report!(
            "Prism {} {} tensors {} vocab {}",
            MODEL,
            ROOT,
            LINKED.len(),
            lex::count()
        );
        report!("image {} coefficients {}", PLAN, WEIGHT_BYTES);
        heap::track_pages(PAGE);
        let mut db = Store::new();
        report!(
            "ADMITTED {} ticks_per_second {}",
            blake3::Hash::from_bytes(resident::identity()).to_hex(),
            frequency()
        );
        let mode = usize::from_le_bytes(header[8..16].try_into().unwrap());
        let persistent = mode == 1;
        let raw = mode == 2;
        assert!(mode <= 2);
        let root = context::Address {
            offset: usize::from_le_bytes(header[16..24].try_into().unwrap()),
            digest: header[32..64].try_into().unwrap(),
        };
        let length = usize::from_le_bytes(header[24..32].try_into().unwrap());
        assert_eq!(prefix.len(), if raw { 0 } else { origin::SIZE });
        report!(
            "CONTRACT {}",
            blake3::Hash::from_bytes(resident::contract()).to_hex()
        );
        let session = if persistent && length > 0 {
            let session = decode::restart(&mut db.archive, root, length);
            report!("RESUMED {} positions", session.sequence.history.len());
            session
        } else {
            fresh(raw, prefix)
        };
        report!(
            "CONTEXT declared {} batch {} archive_bytes {}",
            CONTEXT,
            context::capacity(),
            db.archive.device_capacity()
        );
        report!("PREFIX {} positions", session.sequence.history.len());
        Self {
            db,
            session,
            raw,
            persistent,
            dirty: length == 0,
            prefix,
        }
    }
    fn execute(
        &mut self,
        frame: &mut Frame,
        life: &mut lifecycle::State,
    ) -> Result<(), &'static str> {
        let db = &mut self.db;
        if frame.remaining == 0 {
            // Release old KV ownership before reconstructing the prefix.
            self.session = fresh(true, &[]);
            if !self.raw {
                self.session = fresh(false, self.prefix);
            }
            db.products = Default::default();
            db.paths = Default::default();
            db.archive.cursor = 0;
            self.dirty = true;
            release_workspace(db);
            report!("RESET");
            return Ok(());
        }
        let ids = match self.session.prepare(self.raw, frame.bytes()) {
            Ok(ids) => ids,
            Err(reason) => {
                release_workspace(db);
                return Err(reason);
            }
        };
        let tokens = frame.tag;
        let begin = ticks();
        db.request += 1;
        db.totals.set([0; 3]);
        db.receipt = Default::default();
        let emit = |bytes: &[u8]| report!("TEXT {:?}", bytes);
        let result = if self.raw {
            self.session
                .sequence
                .complete(db, &ids, (tokens != 0).then_some(tokens), life, emit)
        } else {
            self.session
                .ask(db, life, &ids, (tokens != 0).then_some(tokens), emit)
        };
        self.dirty |= result.is_ok();
        match result {
            Err(_) => (),
            Ok((_, _, stop)) => report!("END {}", if stop { "stop" } else { "length" }),
        }
        drop(ids);
        release_workspace(db);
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
            "BASIS group_blocks {} group_bytes {} dictionary_bytes {} omitted_mlp_positions {}",
            r.groups,
            size_of::<packed::Group>(),
            packed::DICTIONARY_BYTES,
            r.omitted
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
        result.map(|_| ())
    }
    fn unbind(self) {
        let Self {
            mut db,
            mut session,
            persistent,
            dirty,
            ..
        } = self;
        if persistent && dirty {
            match decode::checkpoint(&mut session, &mut db.archive) {
                Ok((addr, len)) => report!(
                    "CHECKPOINT {} {} {}",
                    addr.offset,
                    len,
                    blake3::Hash::from_bytes(addr.digest).to_hex()
                ),
                Err(reason) => report!("REJECT {}", reason),
            }
        }
        let stats = &db.archive.stats;
        report!(
            "INDEX resident_scans {} fetched_tiles {}",
            stats.index_resident,
            stats.index_fetches
        );
        report!(
            "HISTORY reads {} writes {} received {} sent {} end {}",
            stats.reads,
            stats.writes,
            stats.received,
            stats.sent,
            db.archive.cursor
        );
    }
}
