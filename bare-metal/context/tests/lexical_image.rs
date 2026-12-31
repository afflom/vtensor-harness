mod table { include!("../.local/system/values.rs"); }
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
include!("../.local/system/catalog.rs");
#[path = "../src/lex.rs"]
mod lex;
