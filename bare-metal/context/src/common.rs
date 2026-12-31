#[cfg(target_os="linux")]
#[allow(dead_code)]
#[path = "../.local/system/platform.rs"]
mod platform;
#[cfg(target_os="linux")]
mod team;
mod selection;
mod strips;
#[allow(unused_parens)]
#[path = "../.local/system/table.rs"]
mod table;
mod context;
mod demand;
mod reuse;
mod paths;
mod chat;
#[allow(dead_code)]
mod chat_binding;
#[allow(dead_code)]
#[path = "../.local/system/language.rs"]
mod language;
mod decode;

mod lex;
#[allow(unused_parens)]
#[path = "../.local/system/arithmetic.rs"]
mod law;
mod math;
mod ports;

use ports::Port;
#[path = "../.local/system/lifecycle.rs"]
mod lifecycle;
#[path = "../.local/system/protocol.rs"]
mod protocol;
#[allow(dead_code, unused_attributes)]
#[path = "../.local/swiglu.rs"]
mod vtensor_vector_swiglu;
include!("../.local/system/catalog.rs");

static BASE: AtomicUsize = AtomicUsize::new(0);
fn disk_size(i: usize) -> usize {
    assert_eq!(i, context::WEIGHTS_DRIVE);
    BASE.load(Ordering::Relaxed)
        .checked_add(WEIGHT_BYTES.next_multiple_of(PAGE))
        .unwrap()
}
#[derive(Clone, Copy)]
struct Weight {
    disk: usize,
    off: usize,
    len: usize,
    fmt: u32,
    n: usize,
    rows: usize,
    count: usize,
    pitch: usize,
    stride: usize,
    program: Option<Program>,
    scalar: Option<table::Table>,
}
include!("products.rs");
mod arena;
mod resident;
use resident::{ticks, Store};
