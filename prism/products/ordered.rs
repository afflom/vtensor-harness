//! A single resolved group of ordered Q8 operands. Neither the plan nor a
//! sealed projection owns memory. The host grants all input and output spans.
use super::product::{
    symbols::{basis, Block, Operand, Sealed},
    Coordinate, Grid,
};

pub struct Plan<'a> {
    slots: &'a [&'a [Operand]],
    blocks: usize,
}

#[derive(Clone, Copy)]
enum Source<'a> {
    Encoded(&'a [u8]),
    Ranks(&'a [Block]),
}
/// Bind row boundaries at the same time as the coordinate. Equal total
/// block counts do not imply interchangeable reduction boundaries.
#[derive(Clone, Copy)]
pub struct Extent {
    key: Coordinate,
    blocks: usize,
}
impl Extent {
    pub fn new(digest: [u8; 32], grid: Grid, blocks: usize, rows: usize) -> Option<Self> {
        Some(Self {
            key: Coordinate::new(digest, grid, blocks, rows)?,
            blocks,
        })
    }
    pub fn key(self) -> Coordinate {
        self.key
    }
    /// The host admits the digest of the original immutable extent.
    pub fn encoded(self, bytes: &[u8]) -> Option<Projection<'_>> {
        self.key.encoded(bytes)?;
        Some(Projection {
            extent: self,
            source: Source::Encoded(bytes),
        })
    }
    pub fn sealed<B: AsMut<[Block]> + AsRef<[Block]>>(
        self,
        v: &Sealed<B>,
    ) -> Option<Projection<'_>> {
        (self.key == v.key()).then(|| Projection {
            extent: self,
            source: Source::Ranks(v.blocks()),
        })
    }
}
#[derive(Clone, Copy)]
pub struct Projection<'a> {
    extent: Extent,
    source: Source<'a>,
}
impl Projection<'_> {
    pub fn key(&self) -> Coordinate {
        self.extent.key
    }
}

impl<'a> Plan<'a> {
    pub fn resolve(slots: &'a [&'a [Operand]]) -> Option<Self> {
        let blocks = slots.first()?.len();
        if blocks == 0
            || !slots
                .iter()
                .all(|s| s.len() == blocks && s.iter().all(|x| x.scale.is_finite()))
        {
            return None;
        }
        Some(Self { slots, blocks })
    }

    pub fn fold(&self, projection: Projection<'_>, first: usize, output: &mut [f32]) -> Option<()> {
        self.execute(projection, first, output, None)
    }

    /// Publish a read-only view only after consuming every source block.
    /// Its lifetime depends on the grant alone, independent of this route.
    pub fn publish<'g>(
        &self,
        extent: Extent,
        bytes: &[u8],
        grant: &'g mut [Block],
        output: &mut [f32],
    ) -> Option<Projection<'g>> {
        if grant.len() != extent.key.blocks()
            || grant.len() / self.blocks != output.len() / self.slots.len()
        {
            return None;
        }
        self.execute(extent.encoded(bytes)?, 0, output, Some(grant))?;
        Some(Projection {
            extent,
            source: Source::Ranks(grant),
        })
    }

    fn execute(
        &self,
        projection: Projection<'_>,
        first: usize,
        output: &mut [f32],
        mut grant: Option<&mut [Block]>,
    ) -> Option<()> {
        if projection.extent.blocks != self.blocks {
            return None;
        }
        let grid = projection.key().grid();
        let width = self.slots.len();
        let start = first.checked_mul(self.blocks)?;
        let end = start.checked_add((output.len() / width).checked_mul(self.blocks)?)?;
        if output.is_empty()
            || !output.len().is_multiple_of(width)
            || end > projection.key().blocks()
        {
            return None;
        }
        let alphabet = basis(grid);
        let mut index = start;
        for row in output.chunks_exact_mut(width) {
            row.fill(0.);
            for k in 0..self.blocks {
                let decoded;
                let weight = match projection.source {
                    Source::Ranks(v) => &v[index],
                    Source::Encoded(v) => {
                        let offset = index * grid.bytes();
                        decoded = Block::read(grid, &v[offset..offset + grid.bytes()])?;
                        if let Some(dst) = &mut grant {
                            dst[index] = decoded;
                        }
                        &decoded
                    }
                };
                for (y, x) in row.iter_mut().zip(self.slots) {
                    let a = &x[k];
                    let n = weight.integer(&alphabet, a);
                    *y += (weight.scale * a.scale) * (n as f32);
                }
                index += 1;
            }
            for y in row {
                *y = grid.normalize(*y)?;
            }
        }
        Some(())
    }
}
