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
impl<T> Default for Paths<T> {
    fn default() -> Self {
        Self {
            edges: BTreeMap::new(),
            order: BTreeSet::new(),
            next: 0,
            bytes: 0,
        }
    }
}
impl<T> Paths<T> {
    pub fn len(&self) -> usize {
        self.edges.len()
    }
    pub fn get(&self, parent: Prefix, token: usize) -> Option<&Node<T>> {
        self.edges.get(&(parent, token))
    }
    fn touch(&mut self, edge: Edge, request: usize) -> Option<&mut Node<T>> {
        let n = self.edges.get_mut(&edge)?;
        if request != n.last {
            assert!(self.order.remove(&(n.last, Reverse(n.id), edge)));
            assert!(self.order.insert((request, Reverse(n.id), edge)));
            n.last = request;
        }
        Some(n)
    }
    // Only the next child selected by the numerical program is requested.
    pub fn terminal(
        &mut self,
        parent: Prefix,
        token: usize,
        request: usize,
    ) -> Option<(Prefix, &Vec<f32>)> {
        let node = self.touch((parent, token), request)?;
        let input = node.readout.as_ref()?;
        Some((node.id, input))
    }
    // A terminal observation is optional. An intermediate transition with
    // no vocabulary input can supply a parent but cannot answer a request.
    // Carry the confirmed readout and the predecessor at the live
    // boundary out of this one pass. Neither needs a second root walk.
    pub fn resolve(&mut self, ids: &[usize], request: usize, live_len: usize) -> Resolution<'_> {
        let mut r = Resolution {
            matched: 0,
            tip: ROOT,
            live: ROOT,
            readout: None,
        };
        let Some((&last, prefix)) = ids.split_last() else {
            return r;
        };
        for &token in prefix {
            let Some(n) = self.touch((r.tip, token), request) else {
                return r;
            };
            r.tip = n.id;
            r.matched += 1;
            if r.matched == live_len {
                r.live = r.tip;
            }
        }
        if let Some((id, readout)) = self.terminal(r.tip, last, request) {
            r.tip = id;
            r.matched += 1;
            if r.matched == live_len {
                r.live = id;
            }
            r.readout = Some(readout);
        }
        r
    }
    // Only confirmed, fully recorded transitions are published. A later
    // terminal observation enriches the same identity without copying state.
    pub fn publish(
        &mut self,
        parent: Prefix,
        token: usize,
        state: T,
        readout: Option<Vec<f32>>,
        charge: usize,
        request: usize,
    ) -> Prefix {
        if let Some(node) = self.touch((parent, token), request) {
            if let Some(new) = readout {
                if let Some(old) = &node.readout {
                    assert!(old
                        .iter()
                        .map(|v| v.to_bits())
                        .eq(new.iter().map(|v| v.to_bits())));
                } else {
                    node.readout = Some(new);
                }
            }
            return node.id;
        }
        self.next = self.next.checked_add(1).unwrap();
        let id = Prefix(self.next);
        self.bytes = self.bytes.checked_add(charge).unwrap();
        assert!(self.order.insert((request, Reverse(id), (parent, token))));
        self.edges.insert(
            (parent, token),
            Node {
                id,
                state,
                readout,
                last: request,
                charge,
            },
        );
        id
    }
    // A parent is touched on every traversal to its children. Within one
    // request children have higher ids, so this order always prunes leaves
    // before their ancestors. No handles survive a trim.
    pub fn trim(&mut self, budget: usize) {
        self.prune(budget, None);
    }
    // Current-request ancestors are pinned until the tip is consumed.
    pub fn prune(&mut self, budget: usize, protected: Option<usize>) {
        // The protected request is the newest epoch. If it reaches the
        // front there are no older candidates left. No victim list or sort.
        while self.bytes > budget {
            let &(last, _, edge) = self.order.first().unwrap();
            if Some(last) == protected {
                break;
            }
            self.order.pop_first();
            self.bytes -= self.edges.remove(&edge).unwrap().charge;
        }
    }
}
