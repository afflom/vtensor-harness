#[cfg(target_os="linux")]
mod team;
mod selection;
mod strips;
mod table;
mod context;
mod demand;
mod reuse;
mod paths;
mod chat;
mod chat_binding;
mod decode;

mod lex;
mod math;
mod ports;

use ports::Port;
#[path = "../.local/system/lifecycle.rs"]
mod lifecycle;
#[allow(dead_code, unused_attributes)]
#[path = "../.local/swiglu.rs"]
mod vtensor_vector_swiglu;
include!("../.local/system/catalog.rs");

static BASE: AtomicUsize = AtomicUsize::new(0);
fn disk_size(i: usize) -> usize {
    assert_eq!(i, 0);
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
}
impl Weight {
    fn expert_base(self, id: usize) -> usize {
        self.off + self.pitch * id
    }
}
include!("products.rs");
#[inline]
fn binding(layer: Option<usize>, role: Port) -> Weight {
    let key = BINDINGS[layer.unwrap_or(LAYERS)][role as usize];
    LINKED[key.checked_sub(1).expect("unbound operand")]
}
mod arena;
mod resident;
use resident::{ticks, Store};
