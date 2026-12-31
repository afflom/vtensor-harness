//! The enclosing provider fixes the program, arithmetic and reset scope.
//! An edge is an interned exact (parent, token) relation. Its id is local
//! to this scope and never recycled. Physical addresses never enter a key.
use alloc::collections::{BTreeMap, BTreeSet};
use alloc::vec::Vec;
use core::cmp::Reverse;

#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd)]
pub struct Prefix(usize);
pub const ROOT: Prefix = Prefix(0);
type Edge = (Prefix, usize);
pub type Rank = (usize, Reverse<Prefix>, Edge);
pub struct Resolution<'a> {
    pub matched: usize,
    pub tip: Prefix,
    pub live: Prefix,
    pub readout: Option<&'a Vec<f32>>,
}
pub struct Node<T> {
    pub id: Prefix,
    pub state: T,
    pub readout: Option<Vec<f32>>,
    last: usize,
    charge: usize,
}
pub struct Paths<T> {
    edges: BTreeMap<Edge, Node<T>>,
    order: BTreeSet<Rank>,
    next: usize,
    pub bytes: usize,
}
include!("../.local/system/ancestry.rs");
