//! Board-owned immutable extents. Physical offsets never enter the identity.
//! A head is published only after K, V, index and recurrent bytes are durable.
use super::{Host, Kappa, Provider};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Extent {
    parent: Kappa,
    first: u64,
    end: u64,
    payload: Kappa,
    // Serialized bytes per key, value and index row, then recurrent snapshot length.
    layout: [u32; 4],
}
impl Extent {
    fn address<H: Host>(&self) -> Kappa {
        let mut wire = [0; 2 * size_of::<Kappa>() + 2 * size_of::<u64>() + size_of::<[u32; 4]>()];
        let mut rest = &mut wire[..];
        for part in [
            &self.parent[..],
            &self.payload,
            &self.first.to_le_bytes(),
            &self.end.to_le_bytes(),
        ] {
            let (dst, next) = rest.split_at_mut(part.len());
            dst.copy_from_slice(part);
            rest = next;
        }
        for (dst, n) in rest.chunks_exact_mut(size_of::<u32>()).zip(self.layout) {
            dst.copy_from_slice(&n.to_le_bytes());
        }
        H::kappa(&wire)
    }
    fn bytes(&self) -> Option<usize> {
        let rows = usize::try_from(self.end.checked_sub(self.first)?).ok()?;
        let stride = self.layout[..3]
            .iter()
            .try_fold(0usize, |n, &s| n.checked_add(s as usize))?;
        rows.checked_mul(stride)?
            .checked_add(self.layout[3] as usize)
    }
    pub fn payload(&self) -> Kappa {
        self.payload
    }
}

pub struct Cells {
    model: Kappa,
    head: Kappa,
    end: u64,
    layout: [u32; 4],
}

#[derive(Default, Copy, Clone, Debug)]
pub struct Charge {
    pub read: usize,
    pub verified: usize,
    pub written: usize,
    pub selected: usize,
    pub workspace: usize,
}

// A publication permits a host to retain the exact validated bytes. Only a
// shared slice is exposed. Moving the owner back out invalidates the witness.
pub struct Sealed<B> {
    payload: Kappa,
    data: B,
}
impl<B: AsRef<[u8]>> Sealed<B> {
    pub fn borrow(&self) -> Sealed<&[u8]> {
        Sealed {
            payload: self.payload,
            data: self.data.as_ref(),
        }
    }
    pub fn into_inner(self) -> B {
        self.data
    }
}
impl<'a> Sealed<&'a [u8]> {
    pub fn persist<B: From<&'a [u8]> + AsRef<[u8]>>(self) -> Option<Sealed<B>> {
        let data = B::from(self.data);
        if data.as_ref() != self.data {
            return None;
        }
        Some(Sealed {
            data,
            payload: self.payload,
        })
    }
    pub fn bytes(&self) -> &'a [u8] {
        self.data
    }
}
pub enum Borrowed<'a> {
    Resident(Sealed<&'a [u8]>),
    External(&'a [u8]),
}
impl<'a> Borrowed<'a> {
    fn resolve<H: Host>(self, e: Extent, charge: &mut Charge) -> Option<&'a [u8]> {
        let (payload, data) = match self {
            Self::Resident(b) => (b.payload, b.data),
            Self::External(data) => {
                charge.verified = charge.verified.checked_add(data.len())?;
                (H::kappa(data), data)
            }
        };
        (payload == e.payload && data.len() == e.bytes()?).then_some(data)
    }
}
pub trait CellHost: Host {
    // Remaining working memory after existing live allocations, in bytes.
    fn available(&self) -> usize;
    // Publish atomically. A refused publication must not invalidate the old head.
    fn publish(&mut self, id: Kappa, extent: Extent, bytes: Sealed<&[u8]>) -> Option<usize>;
    fn extent(&self, id: Kappa) -> Option<Extent>;
    // Return the borrowed representation and the actual transport charge.
    fn borrow(&mut self, payload: Kappa) -> Option<(Borrowed<'_>, usize)>;
    fn settle_cells(&mut self, provider: Kappa, charge: Charge, ok: bool);
}

impl<H: CellHost> Provider<H> {
    pub fn cells(&self, sequence: Kappa, layout: [u32; 4]) -> Option<Cells> {
        if self.activation != self.host.capabilities() || layout[..3].contains(&0) {
            return None;
        }
        let mut root = [0; 3 * size_of::<Kappa>()];
        for (dst, src) in root.chunks_exact_mut(size_of::<Kappa>()).zip([
            self.activation.model,
            self.activation.weights,
            sequence,
        ]) {
            dst.copy_from_slice(&src);
        }
        Some(Cells {
            model: self.activation.model,
            head: H::kappa(&root),
            end: 0,
            layout,
        })
    }
    pub fn append(
        &mut self,
        cells: &mut Cells,
        first: u64,
        count: u64,
        bytes: &[u8],
    ) -> Option<()> {
        self.start()?;
        let mut charge = Charge::default();
        let result = (|| {
            if cells.model != self.activation.model
                || self.activation != self.host.capabilities()
                || first != cells.end
                || count == 0
            {
                return None;
            }
            let e = Extent {
                parent: cells.head,
                first,
                end: first.checked_add(count)?,
                layout: cells.layout,
                payload: H::kappa(bytes),
            };
            if e.bytes()? != bytes.len() {
                return None;
            }
            let id = e.address::<H>();
            charge.written = self.host.publish(
                id,
                e,
                Sealed {
                    payload: e.payload,
                    data: bytes,
                },
            )?;
            cells.head = id;
            cells.end = e.end;
            Some(())
        })();
        self.host.settle_cells(self.id, charge, result.is_some());
        self.release(result)
    }
    // Restore recurrence independently of attention order, exclusively from
    // the latest committed generation.
    pub fn restore(&mut self, cells: &Cells, dst: &mut [u8]) -> Option<()> {
        self.start()?;
        let mut charge = Charge::default();
        let result = (|| {
            if cells.model != self.activation.model
                || self.activation != self.host.capabilities()
                || dst.len() != cells.layout[3] as usize
                || cells.end == 0
            {
                return None;
            }
            let e = self.host.extent(cells.head)?;
            if e.address::<H>() != cells.head || e.layout != cells.layout || e.end != cells.end {
                return None;
            }
            let (data, moved) = self.host.borrow(e.payload)?;
            charge.read = moved;
            let data = data.resolve::<H>(e, &mut charge)?;
            dst.copy_from_slice(&data[data.len() - dst.len()..]);
            Some(())
        })();
        self.host.settle_cells(self.id, charge, result.is_some());
        self.release(result)
    }
    // The callback consumes K | V | index rows in exact selector order, including
    // duplicates. Historical extents never replace current recurrence.
    pub fn select(
        &mut self,
        cells: &Cells,
        rows: &[u64],
        workspace: usize,
        mut consume: impl FnMut(u64, &[u8], &[u8], &[u8]) -> Option<()>,
    ) -> Option<()> {
        self.start()?;
        let mut charge = Charge {
            workspace,
            ..Charge::default()
        };
        let result = (|| {
            if cells.model != self.activation.model
                || self.activation != self.host.capabilities()
                || workspace > self.host.available()
                || rows.iter().any(|&i| i >= cells.end)
            {
                return None;
            }
            let [k, v, idx, _] = cells.layout.map(|s| s as usize);
            let stride = k.checked_add(v)?.checked_add(idx)?;
            let mut rest = rows;
            while let Some(&row) = rest.first() {
                let mut id = cells.head;
                let mut end = cells.end;
                let e = loop {
                    let e = self.host.extent(id)?;
                    if e.address::<H>() != id
                        || e.end != end
                        || e.first >= end
                        || e.layout != cells.layout
                    {
                        return None;
                    }
                    if row >= e.first {
                        break e;
                    }
                    id = e.parent;
                    end = e.first;
                };
                let (data, moved) = self.host.borrow(e.payload)?;
                charge.read = charge.read.checked_add(moved)?;
                let data = data.resolve::<H>(e, &mut charge)?;

                while let Some((&i, tail)) = rest.split_first() {
                    if i < e.first || i >= e.end {
                        break;
                    }
                    let offset = usize::try_from(i - e.first).ok()?.checked_mul(stride)?;
                    let r = &data[offset..offset + stride];
                    consume(i, &r[..k], &r[k..k + v], &r[k + v..])?;
                    charge.selected += 1;
                    rest = tail;
                }
            }
            Some(())
        })();
        self.host.settle_cells(self.id, charge, result.is_some());
        self.release(result)
    }
}
