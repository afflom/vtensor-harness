//! A provider owns the verified catalog and grants the actual backing slice.
//! Only immutable rank coordinates may outlive a call. No route, sequence,
//! activation, result or pointer to the original mapping is retained.
use super::ordered::{Extent, Plan};
use super::product::{
    symbols::{Block, Operand},
    Coordinate, Grid,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Binding {
    pub checkpoint: [u8; 32],
    pub basis: [u8; 32],
    pub program: [u8; 32],
}
#[derive(Clone, Copy)]
pub struct View {
    binding: Binding,
    extent: Extent,
    rows: usize,
}
impl View {
    pub fn new(
        binding: Binding,
        digest: [u8; 32],
        grid: Grid,
        columns: usize,
        rows: usize,
    ) -> Option<Self> {
        Some(Self {
            binding,
            extent: Extent::new(digest, grid, columns, rows)?,
            rows,
        })
    }
    pub fn coordinate(self) -> Coordinate {
        self.extent.key()
    }
    pub fn bytes(self) -> usize {
        self.coordinate().bytes()
    }
    // Evaluate the complete cost of each disclosed lifetime in one unit.
    // A shared resource schedule may include overlapping work. Its finish
    // time comes from the provider, never from summing component durations.
    pub fn admit(self, available: usize, encoded: Cost, retained: Cost) -> Option<Choice> {
        let key = self.coordinate();
        let a = encoded.live_bytes >= key.blocks() * key.grid().bytes()
            && encoded.live_bytes <= available;
        let b = retained.live_bytes >= self.bytes() && retained.live_bytes <= available;
        match (a, b) {
            (false, false) => None,
            (true, false) => Some(Choice::Encoded),
            (false, true) => Some(Choice::Retained),
            (true, true) => Some(if retained < encoded {
                Choice::Retained
            } else {
                Choice::Encoded
            }),
        }
    }
    // The authority authenticates this exact borrowed source. The prepared
    // lifetime is independent of the source lifetime and any prior request.
    pub fn publish<'g>(
        self,
        bytes: &[u8],
        storage: &'g mut [Block],
        columns: &[&[Operand]],
        out: &mut [f32],
        authenticate: impl FnOnce(Binding, Coordinate, &[u8]) -> bool,
    ) -> Option<Executable<'g>> {
        let key = self.coordinate();
        if storage.len() != key.blocks() || !authenticate(self.binding, key, bytes) {
            return None;
        }
        if out.len() != self.rows.checked_mul(columns.len())? {
            return None;
        }
        let plan = Plan::resolve(columns)?;
        #[cfg(target_arch = "x86_64")]
        let leaf = {
            let _ = plan;
            if columns[0].len() != key.blocks() / self.rows {
                return None;
            }
            super::x86::Kernel::admit(key.grid())?.publish(bytes, storage, columns, out)?;
            &*storage
        };
        #[cfg(not(target_arch = "x86_64"))]
        let leaf = plan.publish(self.extent, bytes, storage, out)?;
        Some(Executable { view: self, leaf })
    }
}
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Cost {
    pub finish_ns: u64,
    pub live_bytes: usize,
}
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Choice {
    Encoded,
    Retained,
}

pub struct Executable<'g> {
    view: View,
    #[cfg(target_arch = "x86_64")]
    leaf: &'g [Block],
    #[cfg(not(target_arch = "x86_64"))]
    leaf: super::ordered::Projection<'g>,
}
impl Executable<'_> {
    // A live provider must authorize every use, including returning routes.
    // Bind row boundaries, signed basis and kernel before issuing a borrow.
    pub fn apply(
        &self,
        requested: View,
        active: impl FnOnce(Binding, Coordinate) -> bool,
        columns: &[&[Operand]],
        out: &mut [f32],
    ) -> Option<()> {
        let key = requested.coordinate();
        if self.view.binding != requested.binding
            || self.view.coordinate() != key
            || out.len() != requested.rows.checked_mul(columns.len())?
            || !active(requested.binding, key)
        {
            return None;
        }
        let plan = Plan::resolve(columns)?;
        #[cfg(target_arch = "x86_64")]
        {
            let _ = plan;
            if columns[0].len() != key.blocks() / requested.rows {
                return None;
            }
            super::x86::Kernel::admit(key.grid())?.fold(
                super::x86::View::Resident(self.leaf),
                columns,
                0,
                out,
            )
        }
        #[cfg(not(target_arch = "x86_64"))]
        plan.fold(self.leaf, 0, out)
    }
}
