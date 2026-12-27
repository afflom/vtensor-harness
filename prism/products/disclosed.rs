//! A complete gate/up route. The activation coordinate, rather than the
//! address of the matrix, determines which integer results must coexist.
//! The provider owns every slice. No locks, weight copy or heap allocation.
#![no_std]
#![forbid(unsafe_code)]
include!("rows.rs");

const EMPTY: i16 = i16::MIN;
const PAIRS: usize = GRID / 2;
const PAIR_WIDTH: usize = SYMBOLS * SYMBOLS;

#[derive(Clone, Copy, Default)]
pub struct Visit {
    word: u32,
    ordinal: usize,
    first: usize,
    last: usize,
    slot: usize,
    occupied_until: usize,
}

// Sort only the activation metadata. A coordinate owns its column from
// first through last disclosed block, even across intervening gaps. Colour
// these intervals in start order. Each new column is necessary because
// all existing columns are simultaneously live at that start.
fn colour(visits: &mut [Visit], per_block: usize) -> usize {
    visits.sort_unstable_by_key(|v| (v.word, v.ordinal));
    let mut rest = &mut *visits;
    while let Some(head) = rest.first() {
        let n = rest.partition_point(|v| v.word == head.word);
        let (run, tail) = rest.split_at_mut(n);
        let first = run[0].ordinal;
        let last = run[n - 1].ordinal / per_block;
        for v in run {
            v.first = first;
            v.last = last;
        }
        rest = tail;
    }
    visits.sort_unstable_by_key(|v| v.ordinal);
    let mut peak = 0;
    for i in 0..visits.len() {
        let first = visits[i].first;
        if first != i {
            visits[i].slot = visits[first].slot;
            continue;
        }
        let block = i / per_block;
        let free = visits[..peak]
            .iter()
            .position(|v| v.occupied_until <= block)
            .unwrap_or(peak);
        visits[free].occupied_until = visits[i].last + 1;
        visits[i].slot = free;
        peak = peak.max(free + 1);
    }
    peak
}

pub struct Activation<'a> {
    pub scale: f32,
    pub codes: &'a [i8; LANES],
}
#[derive(Clone, Copy)]
pub struct Matrix<'a> {
    pub grid: Grid,
    pub bytes: &'a [u8],
}
pub struct Selected<'a> {
    pub gate: Matrix<'a>,
    pub up: Matrix<'a>,
}

pub fn visits(blocks: usize) -> Option<usize> {
    blocks.checked_mul(CODES * (1 + PAIRS))
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Traversal {
    Rows,
    Activation,
}

/// Independent, non-overlapping critical-path times in one provider clock.
/// Include routing, first use, transport, synchronization and release in the
/// supplied quote. An absent quote cannot win admission.
pub struct Quote {
    pub order: Traversal,
    pub ticks: u128,
    pub competing_bytes: usize,
}

pub struct Schedule<'a> {
    inputs: &'a [Activation<'a>],
    selection: &'a [Selected<'a>],
    vectors: &'a [Visit],
    pairs: &'a [Visit],
    rows: usize,
    first: usize,
    width: usize,
    roots: usize,
    extent: usize,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Work {
    pub vectors: usize,
    pub pairs: usize,
}

impl<'a> Schedule<'a> {
    pub fn disclose(
        inputs: &'a [Activation<'a>],
        selection: &'a [Selected<'a>],
        visits_space: &'a mut [Visit],
    ) -> Option<Self> {
        if inputs.is_empty() || selection.is_empty() {
            return None;
        }
        let mut indexed = false;
        let mut explicit = false;
        let mut rows = None;
        for s in selection {
            for m in [s.gate, s.up] {
                let pitch = inputs.len().checked_mul(m.grid.bytes())?;
                let count = m.bytes.len() / pitch;
                if count == 0
                    || m.bytes.len() % pitch != 0
                    || rows.replace(count).is_some_and(|r| r != count)
                {
                    return None;
                }
                match m.grid {
                    Grid::Indexed => indexed = true,
                    Grid::Explicit => explicit = true,
                }
            }
        }
        let count = visits(inputs.len())?;
        let (vectors, pairs) = visits_space
            .get_mut(..count)?
            .split_at_mut(inputs.len() * CODES);
        for (k, x) in inputs.iter().enumerate() {
            if !x.scale.is_finite() {
                return None;
            }
            for (j, chunk) in x.codes.as_chunks::<GRID>().0.iter().enumerate() {
                let ordinal = k * CODES + j;
                let bytes = chunk.map(|v| v as u8);
                vectors[ordinal] = Visit {
                    word: u32::from_le_bytes(bytes),
                    ordinal,
                    ..Visit::default()
                };
                for (i, &pair) in bytes.as_chunks::<2>().0.iter().enumerate() {
                    let ordinal = ordinal * PAIRS + i;
                    pairs[ordinal] = Visit {
                        word: u16::from_le_bytes(pair).into(),
                        ordinal,
                        ..Visit::default()
                    };
                }
            }
        }
        let split = GRID_BYTES / GRID * PATTERNS;
        let first = if indexed { 0 } else { split };
        let width = (if explicit { VECTORS * PATTERNS } else { split }) - first;
        let roots = colour(vectors, CODES).checked_mul(width)?;
        let extent = roots.checked_add(colour(pairs, CODES * PAIRS).checked_mul(PAIR_WIDTH)?)?;
        Some(Self {
            inputs,
            selection,
            vectors,
            pairs,
            rows: rows?,
            first,
            width,
            roots,
            extent,
        })
    }
    pub fn slots(&self) -> usize {
        self.extent
    }
    pub fn outputs(&self) -> Option<usize> {
        self.rows.checked_mul(self.selection.len())?.checked_mul(2)
    }
    pub fn bytes(&self) -> Option<usize> {
        self.slots()
            .checked_mul(size_of::<i16>())?
            .checked_add(visits(self.inputs.len())?.checked_mul(size_of::<Visit>())?)?
            .checked_add(self.outputs()?.checked_mul(size_of::<f32>())?)
    }
    // Same verified matrices, activation, expert order and output views.
    pub fn direct(&self, out: &mut [f32]) -> Option<()> {
        let out = out.get_mut(..self.outputs()?)?;
        for (m, matrix) in self
            .selection
            .iter()
            .flat_map(|s| [s.gate, s.up])
            .enumerate()
        {
            let pitch = self.inputs.len() * matrix.grid.bytes();
            for (j, row) in matrix.bytes.chunks_exact(pitch).enumerate() {
                let mut sum = 0.;
                for (block, x) in row.chunks_exact(matrix.grid.bytes()).zip(self.inputs) {
                    sum += Expert::prepare(matrix.grid, block)?.term(x.scale, x.codes);
                }
                out[m * self.rows + j] = matrix.grid.normalize(sum)?;
            }
        }
        Some(())
    }
    pub fn select(
        &self,
        capacity: usize,
        quotes: impl IntoIterator<Item = Quote>,
    ) -> Option<Traversal> {
        let common = self.bytes()?.checked_sub(self.slots() * size_of::<i16>())?;
        quotes
            .into_iter()
            .filter_map(|q| {
                let required = match q.order {
                    Traversal::Rows => common,
                    Traversal::Activation => self.bytes()?,
                };
                let peak = required.checked_add(q.competing_bytes)?;
                (peak <= capacity).then_some((q.ticks, peak, q.order))
            })
            .min_by_key(|&(ticks, peak, _)| (ticks, peak))
            .map(|(_, _, order)| order)
    }
    // Both legs and all experts participate in one cost decision.
    pub fn run(
        &self,
        capacity: usize,
        quotes: impl IntoIterator<Item = Quote>,
        space: &mut [i16],
        out: &mut [f32],
    ) -> Option<Traversal> {
        let order = self.select(capacity, quotes)?;
        match order {
            Traversal::Rows => self.direct(out)?,
            Traversal::Activation => {
                self.execute(space, out)?;
            }
        }
        Some(order)
    }
    // Expert order comes from the router. Each destination is the gate
    // or up slice of that expert. Only independent rows change order.
    pub fn execute(&self, space: &mut [i16], out: &mut [f32]) -> Option<Work> {
        let space = space.get_mut(..self.extent)?;
        let out = out.get_mut(..self.outputs()?)?;
        let (vectors, pairs) = space.split_at_mut(self.roots);
        let mut work = Work::default();
        out.fill(0.);
        for (k, x) in self.inputs.iter().enumerate() {
            let roots = open::<CODES>(self.vectors, k, self.width, vectors);
            let halves = open::<{ CODES * PAIRS }>(self.pairs, k, PAIR_WIDTH, pairs);
            for (i, selected) in self.selection.iter().enumerate() {
                for (leg, matrix) in [selected.gate, selected.up].into_iter().enumerate() {
                    let pos = (i * 2 + leg) * self.rows;
                    let bytes = matrix.grid.bytes();
                    let pitch = bytes * self.inputs.len();
                    for (row, dst) in matrix
                        .bytes
                        .chunks_exact(pitch)
                        .zip(&mut out[pos..pos + self.rows])
                    {
                        let w =
                            Substitution::prepare(matrix.grid, &row[k * bytes..(k + 1) * bytes])?;
                        let mut integer = 0i32;
                        for (g, ids) in w
                            .coordinates
                            .as_chunks::<GROUP_CODES>()
                            .0
                            .iter()
                            .enumerate()
                        {
                            let mut group = 0i32;
                            for (j, &code) in ids.iter().enumerate() {
                                let lane = g * GROUP_CODES + j;
                                let index = roots[lane] + (usize::from(code) - self.first);
                                let value = &mut vectors[index];
                                if *value == EMPTY {
                                    let mut sum = 0i16;
                                    let symbols = &w.symbols[g][j * GRID..(j + 1) * GRID];
                                    for (p, s) in symbols.chunks_exact(2).enumerate() {
                                        let [a, b] = [usize::from(s[0]), usize::from(s[1])];
                                        let part =
                                            &mut pairs[halves[lane * PAIRS + p] + a * SYMBOLS + b];
                                        if *part == EMPTY {
                                            let u = lane * GRID + 2 * p;
                                            *part = PRODUCTS[a][x.codes[u] as u8 as usize]
                                                + PRODUCTS[b][x.codes[u + 1] as u8 as usize];
                                            work.pairs += 1;
                                        }
                                        sum += *part;
                                    }
                                    *value = sum;
                                    work.vectors += 1;
                                }
                                group += i32::from(*value);
                            }
                            integer += group * i32::from(w.factors[g]);
                        }
                        *dst += (w.scale * x.scale) * (integer as f32);
                        if k + 1 == self.inputs.len() {
                            *dst = matrix.grid.normalize(*dst)?
                        }
                    }
                }
            }
        }
        Some(work)
    }
}
fn open<const N: usize>(
    events: &[Visit],
    k: usize,
    width: usize,
    values: &mut [i16],
) -> [usize; N] {
    core::array::from_fn(|i| {
        let v = events[k * N + i];
        let at = v.slot * width;
        if v.first == v.ordinal {
            values[at..at + width].fill(EMPTY);
        }
        at
    })
}
