//! A complete gate/up route. The activation coordinate, rather than the
//! address of the matrix, determines which integer results must coexist.
//! The provider owns every slice. No locks, weight copy or heap allocation.
#![no_std]
#![forbid(unsafe_code)]
include!("rows.rs");
pub mod symbols;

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
    /// Construct only the canonical contributions that are actually requested.
    Canonical,
    /// Construct the sign orbits together and reconstruct the sign on read.
    Parallel,
    /// Publish both orientations in the encoded sign order for direct indexing.
    Mirrored,
    /// The same direct table, consumed by a resident block-major weight view.
    Prepared,
}

/// Independent, non-overlapping critical-path times in one provider clock.
/// Include routing, first use, transport, synchronization and release in the
/// supplied quote. An absent quote cannot win admission.
pub struct Quote {
    pub order: Traversal,
    pub ticks: u128,
    pub competing_bytes: usize,
}

/// A decoded view of one immutable block. Only the builder can write ranks.
/// The element at (block, output) has no activation-dependent data.
#[derive(Clone)]
pub struct IndexBlock {
    coordinates: [u16; CODES],
    factors: [u8; SUMS],
    scale: f32,
}
impl IndexBlock {
    pub const fn empty() -> Self {
        Self {
            coordinates: [0; CODES],
            factors: [0; SUMS],
            scale: 0.,
        }
    }
    fn encode<const EXPLICIT: bool>(&mut self, block: &[u8]) -> Option<()> {
        self.scale = half(block)?;
        let (codes, aux) = block[HALF..].split_at(CODES);
        for g in 0..SUMS {
            let (high, signs, factor) = fields::<EXPLICIT>(aux, g);
            self.factors[g] = 1 + 2 * factor;
            for i in 0..GROUP_CODES {
                let j = g * GROUP_CODES + i;
                let code = usize::from(codes[j]) + ENTRIES * usize::from((high >> i) & 1);
                let bits = usize::from(signs[i / 2] >> ((i % 2) * GRID)) & (PATTERNS - 1);
                self.coordinates[j] = (code * PATTERNS + bits) as u16;
            }
        }
        Some(())
    }
}

/// Identity of a verified, contiguous projection in the admitted IQ3 basis.
/// The provider supplies the authenticated leaf digest, never a route ordinal,
/// tensor name, activation address or pointer into a particular mapping.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Coordinate {
    digest: [u8; 32],
    explicit: bool,
    blocks: usize,
    rows: usize,
}
impl Coordinate {
    pub fn new(digest: [u8; 32], grid: Grid, blocks: usize, rows: usize) -> Option<Self> {
        let count = blocks.checked_mul(rows)?;
        count.checked_mul(grid.bytes())?;
        count.checked_mul(size_of::<IndexBlock>())?;
        (count != 0).then_some(Self {
            digest,
            explicit: matches!(grid, Grid::Explicit),
            blocks,
            rows,
        })
    }
    pub fn grid(self) -> Grid {
        if self.explicit {
            Grid::Explicit
        } else {
            Grid::Indexed
        }
    }
    pub fn blocks(self) -> usize {
        self.blocks * self.rows
    }
    pub fn bytes(self) -> usize {
        self.blocks() * size_of::<IndexBlock>()
    }
    pub fn encoded(self, bytes: &[u8]) -> Option<Projection<'_>> {
        (bytes.len() == self.blocks() * self.grid().bytes()).then_some(Projection {
            key: self,
            source: View::Encoded(bytes),
        })
    }
    pub fn prepare<B: AsMut<[IndexBlock]> + AsRef<[IndexBlock]>>(
        self,
        bytes: &[u8],
        mut grant: B,
    ) -> Option<Leaf<B>> {
        self.encoded(bytes)?;
        if grant.as_mut().len() != self.blocks() {
            return None;
        }
        transpose(
            Matrix {
                grid: self.grid(),
                bytes,
            },
            self.blocks,
            grant.as_mut(),
        )?;
        Some(Leaf { key: self, grant })
    }
}

fn transpose(matrix: Matrix<'_>, blocks: usize, dst: &mut [IndexBlock]) -> Option<()> {
    let bytes = matrix.grid.bytes();
    let rows = dst.len() / blocks;
    for (j, row) in matrix.bytes.chunks_exact(bytes * blocks).enumerate() {
        for (k, block) in row.chunks_exact(bytes).enumerate() {
            let item = &mut dst[k * rows + j];
            match matrix.grid {
                Grid::Indexed => item.encode::<false>(block)?,
                Grid::Explicit => item.encode::<true>(block)?,
            }
        }
    }
    Some(())
}

/// The grant can be a provider allocation or a borrowed embedded slice.
/// Once sealed there is no dependency on the lifetime of encoded storage.
pub struct Leaf<B> {
    key: Coordinate,
    grant: B,
}
impl<B: AsRef<[IndexBlock]>> Leaf<B> {
    pub fn view(&self) -> Projection<'_> {
        Projection {
            key: self.key,
            source: View::Resident(self.grant.as_ref()),
        }
    }
}

#[derive(Clone, Copy)]
enum View<'a> {
    Encoded(&'a [u8]),
    Resident(&'a [IndexBlock]),
}
#[derive(Clone, Copy)]
pub struct Projection<'a> {
    key: Coordinate,
    source: View<'a>,
}
impl Projection<'_> {
    pub fn key(&self) -> Coordinate {
        self.key
    }
}

#[derive(Clone, Copy)]
pub struct Schedule<'a> {
    program: Option<&'a [IndexBlock]>,
    projections: &'a [Projection<'a>],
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
        Self::build(inputs, selection, &[], visits_space)
    }
    /// Projection order is gate, up for each selected expert. Resident and
    /// encoded legs consume the same activation columns and ordered folds.
    pub fn compose(
        inputs: &'a [Activation<'a>],
        projections: &'a [Projection<'a>],
        visits_space: &'a mut [Visit],
    ) -> Option<Self> {
        if projections.is_empty() || projections.len() % 2 != 0 {
            return None;
        }
        Self::build(inputs, &[], projections, visits_space)
    }
    fn build(
        inputs: &'a [Activation<'a>],
        selection: &'a [Selected<'a>],
        projections: &'a [Projection<'a>],
        visits_space: &'a mut [Visit],
    ) -> Option<Self> {
        if inputs.is_empty() || (selection.is_empty() && projections.is_empty()) {
            return None;
        }
        let mut indexed = false;
        let mut explicit = false;
        let mut rows = None;
        for p in projections {
            let key = p.key;
            if key.blocks != inputs.len() || rows.replace(key.rows).is_some_and(|r| r != key.rows) {
                return None;
            }
            explicit |= key.explicit;
            indexed |= !key.explicit;
        }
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
            program: None,
            projections,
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
    pub fn blocks(&self) -> Option<usize> {
        self.outputs()?.checked_mul(self.inputs.len())
    }
    pub fn prepare<'b>(&'b self, dst: &'b mut [IndexBlock]) -> Option<Schedule<'b>> {
        if self.program.is_some() || !self.projections.is_empty() {
            return None;
        }
        let dst = dst.get_mut(..self.blocks()?)?;
        let span = self.rows * self.inputs.len();
        for (matrix, leaf) in self
            .selection
            .iter()
            .flat_map(|s| [s.gate, s.up])
            .zip(dst.chunks_exact_mut(span))
        {
            transpose(matrix, self.inputs.len(), leaf)?;
        }
        Some(Schedule {
            program: Some(dst),
            ..*self
        })
    }
    /// Preserve only the immutable ordered weight view on a new activation.
    pub fn rebind<'b>(
        &'b self,
        inputs: &'b [Activation<'b>],
        events: &'b mut [Visit],
    ) -> Option<Schedule<'b>> {
        if inputs.len() != self.inputs.len() {
            return None;
        }
        if !self.projections.is_empty() {
            return Schedule::compose(inputs, self.projections, events);
        }
        let mut next = Schedule::disclose(inputs, self.selection, events)?;
        next.program = self.program;
        Some(next)
    }
    pub fn slots(&self) -> usize {
        self.extent
    }
    pub fn slots_for(&self, order: Traversal) -> usize {
        match order {
            Traversal::Rows => 0,
            Traversal::Activation => self.extent,
            Traversal::Canonical | Traversal::Parallel => self.roots / 2,
            Traversal::Mirrored | Traversal::Prepared => self.roots,
        }
    }
    pub fn bytes_for(&self, order: Traversal) -> Option<usize> {
        // A bound program remains live even if direct rows win. An unbound
        // program competes for capacity only in the plan which constructs it.
        let extra = if !self.projections.is_empty() {
            if order != Traversal::Prepared {
                return None;
            }
            let mut bytes = size_of_val(self.projections);
            for (i, p) in self.projections.iter().enumerate() {
                if let View::Resident(blocks) = p.source {
                    // Count an aliased grant once. Two physical copies with
                    // identical content would still consume two grants.
                    if !self.projections[..i]
                        .iter()
                        .any(|q| matches!(q.source, View::Resident(b) if core::ptr::eq(b,blocks)))
                    {
                        bytes = bytes.checked_add(size_of_val(blocks))?;
                    }
                }
            }
            bytes
        } else if self.program.is_some() || order == Traversal::Prepared {
            self.blocks()?.checked_mul(size_of::<IndexBlock>())?
        } else {
            0
        };
        self.slots_for(order)
            .checked_mul(size_of::<i16>())?
            .checked_add(extra)?
            .checked_add(size_of_val(self.vectors))?
            .checked_add(size_of_val(self.pairs))?
            .checked_add(self.outputs()?.checked_mul(size_of::<f32>())?)
    }
    pub fn outputs(&self) -> Option<usize> {
        if self.projections.is_empty() {
            self.rows.checked_mul(self.selection.len())?.checked_mul(2)
        } else {
            self.rows.checked_mul(self.projections.len())
        }
    }
    pub fn bytes(&self) -> Option<usize> {
        self.bytes_for(if self.projections.is_empty() {
            Traversal::Activation
        } else {
            Traversal::Prepared
        })
    }
    // Same verified matrices, activation, expert order and output views.
    pub fn direct(&self, out: &mut [f32]) -> Option<()> {
        if !self.projections.is_empty() {
            return None;
        }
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
        quotes
            .into_iter()
            .filter_map(|q| {
                let required = self.bytes_for(q.order)?;
                let peak = required.checked_add(q.competing_bytes)?;
                (peak <= capacity).then_some((q.ticks, peak, q.order))
            })
            .min_by_key(|&(ticks, peak, _)| (ticks, peak))
            .map(|(_, _, order)| order)
    }
    /// Bind storage only after the provider has priced the complete route.
    /// An admitted program can be lent again to a subsequent activation.
    pub fn dispatch<'b>(
        &'b self,
        capacity: usize,
        quotes: impl IntoIterator<Item = Quote>,
        program: &'b mut [IndexBlock],
        space: &mut [i16],
        out: &mut [f32],
    ) -> Option<(Traversal, Schedule<'b>)> {
        let order = self.select(capacity, quotes)?;
        if space.len() < self.slots_for(order) || out.len() < self.outputs()? {
            return None;
        }
        let bound = if order == Traversal::Prepared
            && self.program.is_none()
            && self.projections.is_empty()
        {
            self.prepare(program)?
        } else {
            *self
        };
        bound.evaluate(order, space, out)?;
        Some((order, bound))
    }
    pub fn run(
        &self,
        capacity: usize,
        quotes: impl IntoIterator<Item = Quote>,
        space: &mut [i16],
        out: &mut [f32],
    ) -> Option<Traversal> {
        self.dispatch(capacity, quotes, &mut [], space, out)
            .map(|(order, _)| order)
    }
    // Expert order comes from the router. Each destination is the gate
    // or up slice of that expert. Only independent rows change order.
    pub fn execute(&self, space: &mut [i16], out: &mut [f32]) -> Option<Work> {
        if !self.projections.is_empty() {
            return None;
        }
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

// Fix the last sign bit to zero. The complementary nibble encodes
// the negative of the *entire* integer vector. Negate the i16 result,
// never the activation (Q8 includes -128). The grid bound in consequence.rs
// reserves i16::MIN and rules out overflow at every partial sum.
const ORBITS: usize = PATTERNS / 2;
const _: () = assert!(ORBITS * size_of::<i16>() == size_of::<u128>());

#[inline(always)]
fn orbit(w: &[u8; GRID], x: &[i8; GRID]) -> [i16; ORBITS] {
    let [a, b, c, d]: [i16; GRID] = core::array::from_fn(|j| i16::from(w[j]) * i16::from(x[j]));
    let ab = a + b;
    let ba = b - a;
    let dc = d + c;
    let dm = d - c;
    // The three free sign bits enumerate (+/-a +/-b +/-c +d).
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    {
        use core::arch::wasm32::*;
        let left = i16x8(ab, ba, -ba, -ab, ab, ba, -ba, -ab);
        let right = i16x8(dc, dc, dc, dc, dm, dm, dm, dm);
        let y = i16x8_add(left, right);
        [
            i16x8_extract_lane::<0>(y),
            i16x8_extract_lane::<1>(y),
            i16x8_extract_lane::<2>(y),
            i16x8_extract_lane::<3>(y),
            i16x8_extract_lane::<4>(y),
            i16x8_extract_lane::<5>(y),
            i16x8_extract_lane::<6>(y),
            i16x8_extract_lane::<7>(y),
        ]
    }
    #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
    {
        [
            dc + ab,
            dc + ba,
            dc - ba,
            dc - ab,
            dm + ab,
            dm + ba,
            dm - ba,
            dm - ab,
        ]
    }
}

// Column origin and stride come from the chosen representation. All
// orientations share the same activation lifetime, including nonadjacent uses.
fn populate<const LAZY: bool, const MIRROR: bool>(
    col: &mut [i16],
    first: usize,
    x: &[i8; GRID],
) -> usize {
    if LAZY {
        col.fill(EMPTY);
        return 0;
    }
    let grid = &TABLES[..SIGNS].as_chunks::<GRID>().0[first..];
    if MIRROR {
        for (dst, w) in col.as_chunks_mut::<PATTERNS>().0.iter_mut().zip(grid) {
            let y = orbit(w, x);
            dst[..ORBITS].copy_from_slice(&y);
            for j in 0..ORBITS {
                dst[PATTERNS - 1 - j] = -y[j];
            }
        }
        col.len() / 2
    } else {
        for (dst, w) in col.as_chunks_mut::<ORBITS>().0.iter_mut().zip(grid) {
            *dst = orbit(w, x);
        }
        col.len()
    }
}

#[inline(always)]
fn fields<const EXPLICIT: bool>(aux: &[u8], g: usize) -> (u8, [u8; GROUP_MASKS], u8) {
    if EXPLICIT {
        let (upper, tail) = aux.split_at(SUMS);
        let (masks, factors) = tail.split_at(SUMS * GROUP_MASKS);
        (
            upper[g],
            masks.as_chunks::<GROUP_MASKS>().0[g],
            (factors[g / 2] >> ((g % 2) * NIBBLE)) & LOW,
        )
    } else {
        let word = u32::from_le_bytes(aux.as_chunks::<GRID>().0[g]);
        let signs: [u8; GROUP_MASKS] = core::array::from_fn(|i| {
            TABLES[SIGNS + ((word as usize >> (i * SELECTOR)) & (ENTRIES / 2 - 1))]
        });
        (0, signs, (word >> (u32::BITS - NIBBLE as u32)) as u8)
    }
}

#[inline(always)]
fn oriented_block<const EXPLICIT: bool, const LAZY: bool>(
    block: &[u8],
    roots: &[usize; CODES],
    table: &mut [i16],
    x: &[i8; LANES],
    builds: &mut usize,
) -> i32 {
    let (codes, aux) = block[HALF..].split_at(CODES);
    let mut integer = 0i32;
    for g in 0..SUMS {
        let (high, signs, factor) = fields::<EXPLICIT>(aux, g);
        let mut group = 0i32;
        for i in 0..GROUP_CODES {
            let lane = g * GROUP_CODES + i;
            let code = usize::from(codes[lane]) + ENTRIES * usize::from((high >> i) & 1);
            let bits = usize::from(signs[i / 2] >> ((i % 2) * GRID)) & (PATTERNS - 1);
            let negative = bits >= ORBITS;
            let canonical = if negative {
                bits ^ (PATTERNS - 1)
            } else {
                bits
            };
            let at = roots[lane] + code * ORBITS + canonical;
            let mut value = table[at];
            if LAZY && value == EMPTY {
                let rank = code + if EXPLICIT { GRID_BYTES / GRID } else { 0 };
                let w = SIGNED[rank][canonical];
                value = 0;
                for j in 0..GRID {
                    value += i16::from(w[j]) * i16::from(x[lane * GRID + j]);
                }
                table[at] = value;
                *builds += 1;
            }
            group += if negative {
                -i32::from(value)
            } else {
                i32::from(value)
            };
        }
        integer += group * i32::from(1 + 2 * factor);
    }
    integer
}

#[inline]
fn prepared_rows<const N: usize>(
    rows: &[IndexBlock],
    roots: &[usize; CODES],
    table: &[i16],
    mut apply: impl FnMut(usize, f32, i32) -> Option<()>,
) -> Option<()> {
    const {
        assert!(N.is_power_of_two());
    }
    let columns: [&[i16; N]; CODES] = roots.map(|at| table[at..at + N].try_into().unwrap());
    for (j, row) in rows.iter().enumerate() {
        let mut integer = 0i32;
        for g in 0..SUMS {
            let mut group = 0i32;
            for i in 0..GROUP_CODES {
                let lane = g * GROUP_CODES + i;
                group += i32::from(columns[lane][usize::from(row.coordinates[lane]) & (N - 1)]);
            }
            integer += group * i32::from(row.factors[g]);
        }
        apply(j, row.scale, integer)?;
    }
    Some(())
}

// Bind the permitted domain once. Every subsequent index is bounded by
// construction from one code byte, its optional high bit and the sign mask.
#[inline]
fn indexed_rows<const EXPLICIT: bool, const N: usize>(
    matrix: Matrix<'_>,
    pitch: usize,
    k: usize,
    roots: &[usize; CODES],
    table: &[i16],
    mut apply: impl FnMut(usize, f32, i32) -> Option<()>,
) -> Option<()> {
    const {
        assert!(N == (if EXPLICIT { ENTRIES * 2 } else { ENTRIES }) * PATTERNS);
    }
    let columns: [&[i16; N]; CODES] = roots.map(|at| table[at..at + N].try_into().unwrap());
    let size = matrix.grid.bytes();
    for (j, row) in matrix.bytes.chunks_exact(pitch).enumerate() {
        let block = &row[k * size..(k + 1) * size];
        let (codes, aux) = block[HALF..].split_at(CODES);
        let mut integer = 0i32;
        for g in 0..SUMS {
            let (high, signs, factor) = fields::<EXPLICIT>(aux, g);
            let mut group = 0i32;
            for i in 0..GROUP_CODES {
                let lane = g * GROUP_CODES + i;
                let code = usize::from(codes[lane]) | (usize::from((high >> i) & 1) << u8::BITS);
                let mask = usize::from(signs[i / 2] >> ((i % 2) * GRID)) & (PATTERNS - 1);
                group += i32::from(columns[lane][code * PATTERNS + mask]);
            }
            integer += group * i32::from(1 + 2 * factor);
        }
        apply(j, half(block)?, integer)?;
    }
    Some(())
}

impl Schedule<'_> {
    /// Direct reference for pre-scale comparison. The final floating point
    /// output alone can hide a discrepancy below a rounding boundary.
    pub fn check_integer(&self, row: usize, k: usize, integer: i32) -> Option<bool> {
        let m = row / self.rows;
        let s = self.selection.get(m / 2)?;
        let matrix = if m % 2 == 0 { s.gate } else { s.up };
        let x = self.inputs.get(k)?;
        let bytes = matrix.grid.bytes();
        let at = ((row % self.rows) * self.inputs.len() + k) * bytes;
        let w = Expert::prepare(matrix.grid, &matrix.bytes[at..at + bytes])?;
        Some(integer == integer_product(&w.coefficients, x.codes))
    }
    pub fn evaluate(&self, order: Traversal, space: &mut [i16], out: &mut [f32]) -> Option<Work> {
        match order {
            Traversal::Rows => {
                self.direct(out)?;
                Some(Work::default())
            }
            Traversal::Activation => self.execute(space, out),
            _ => self.oriented(order, space, out, |_, _, _| {}),
        }
    }
    /// The optional observer receives the destination row, block and integer
    /// before floating-point scaling. The ordinary execution specializes it away.
    pub fn oriented(
        &self,
        order: Traversal,
        space: &mut [i16],
        out: &mut [f32],
        observe: impl FnMut(usize, usize, i32),
    ) -> Option<Work> {
        if !self.projections.is_empty() && order != Traversal::Prepared {
            return None;
        }
        let space = space.get_mut(..self.slots_for(order))?;
        let out = out.get_mut(..self.outputs()?)?;
        match order {
            Traversal::Canonical => self.traverse::<true, false>(space, out, None, observe),
            Traversal::Parallel => self.traverse::<false, false>(space, out, None, observe),
            Traversal::Mirrored => self.traverse::<false, true>(space, out, None, observe),
            Traversal::Prepared => {
                if self.projections.is_empty() && self.program.is_none() {
                    return None;
                }
                self.traverse::<false, true>(space, out, self.program, observe)
            }
            _ => None,
        }
    }
    fn traverse<const LAZY: bool, const MIRROR: bool>(
        &self,
        space: &mut [i16],
        out: &mut [f32],
        program: Option<&[IndexBlock]>,
        mut observe: impl FnMut(usize, usize, i32),
    ) -> Option<Work> {
        let width = if MIRROR { self.width } else { self.width / 2 };
        let out_len = out.len();
        let stride = if MIRROR { PATTERNS } else { ORBITS };
        let first = self.first / PATTERNS;
        let mut work = Work::default();
        out.fill(0.);
        for (k, x) in self.inputs.iter().enumerate() {
            let roots: [usize; CODES] = core::array::from_fn(|i| {
                let v = self.vectors[k * CODES + i];
                let at = v.slot * width;
                if v.first == v.ordinal {
                    work.vectors += populate::<LAZY, MIRROR>(
                        &mut space[at..at + width],
                        first,
                        &x.codes.as_chunks::<GRID>().0[i],
                    );
                }
                at
            });
            // In a mixed route the two encodings occupy disjoint grid ranges.
            let offset = if first == 0 && self.width == VECTORS * PATTERNS {
                GRID_BYTES / GRID * stride
            } else {
                0
            };
            let explicit = roots.map(|at| at + offset);
            for m in 0..out_len / self.rows {
                let pos = m * self.rows;
                let (grid, view) = if let Some(p) = self.projections.get(m) {
                    (p.key.grid(), p.source)
                } else {
                    let s = &self.selection[m / 2];
                    let matrix = if m % 2 == 0 { s.gate } else { s.up };
                    let view = match program {
                        Some(all) => {
                            let at = pos * self.inputs.len();
                            View::Resident(&all[at..at + self.rows * self.inputs.len()])
                        }
                        None => View::Encoded(matrix.bytes),
                    };
                    (matrix.grid, view)
                };
                let mut apply = |j: usize, scale: f32, integer: i32| -> Option<()> {
                    observe(pos + j, k, integer);
                    let dst = &mut out[pos + j];
                    *dst += (scale * x.scale) * (integer as f32);
                    if k + 1 == self.inputs.len() {
                        *dst = grid.normalize(*dst)?
                    }
                    Some(())
                };
                let encoded = match view {
                    View::Encoded(bytes) => bytes,
                    View::Resident(program) => {
                        let at = k * self.rows;
                        let rows = &program[at..at + self.rows];
                        match grid {
                            Grid::Indexed => {
                                prepared_rows::<{ ENTRIES * PATTERNS }>(rows, &roots, space, apply)?
                            }
                            Grid::Explicit => prepared_rows::<{ 2 * ENTRIES * PATTERNS }>(
                                rows, &explicit, space, apply,
                            )?,
                        }
                        continue;
                    }
                };
                let matrix = Matrix {
                    grid,
                    bytes: encoded,
                };
                let bytes = grid.bytes();
                let pitch = self.inputs.len() * bytes;
                if MIRROR {
                    match matrix.grid {
                        Grid::Indexed => indexed_rows::<false, { ENTRIES * PATTERNS }>(
                            matrix, pitch, k, &roots, space, apply,
                        )?,
                        Grid::Explicit => indexed_rows::<true, { 2 * ENTRIES * PATTERNS }>(
                            matrix, pitch, k, &explicit, space, apply,
                        )?,
                    }
                    continue;
                }
                for (j, row) in matrix.bytes.chunks_exact(pitch).enumerate() {
                    let block = &row[k * bytes..(k + 1) * bytes];
                    let integer = match matrix.grid {
                        Grid::Indexed => oriented_block::<false, LAZY>(
                            block,
                            &roots,
                            space,
                            x.codes,
                            &mut work.vectors,
                        ),
                        Grid::Explicit => oriented_block::<true, LAZY>(
                            block,
                            &explicit,
                            space,
                            x.codes,
                            &mut work.vectors,
                        ),
                    };
                    apply(j, half(block)?, integer)?;
                }
            }
        }
        Some(work)
    }
}
/// Provider-side scheduling for projections split across graph nodes. A
/// column belongs to the exact Q8 word and grid, independent of its scale.
/// Workers may publish disjoint column ranges in parallel before borrowing.
pub struct Columns<B> {
    grid: Grid,
    storage: B,
    count: usize,
    distinct: usize,
}
impl<B: AsRef<[Visit]> + AsMut<[Visit]>> Columns<B> {
    pub fn entries(blocks: usize) -> Option<usize> {
        blocks.checked_mul(CODES)
    }
    pub fn plan(grid: Grid, inputs: &[Activation<'_>], mut events: B) -> Option<Self> {
        if inputs.is_empty() {
            return None;
        }
        let count = Self::entries(inputs.len())?;
        let visits = events.as_mut().get_mut(..count)?;
        for (k, x) in inputs.iter().enumerate() {
            if !x.scale.is_finite() {
                return None;
            }
            for (lane, word) in x.codes.as_chunks::<GRID>().0.iter().enumerate() {
                let ordinal = k * CODES + lane;
                visits[ordinal] = Visit {
                    word: u32::from_le_bytes(word.map(|v| v as u8)),
                    ordinal,
                    ..Visit::default()
                };
            }
        }
        visits.sort_unstable_by_key(|v| v.word);
        let mut previous = None;
        let mut distinct = 0;
        for v in visits.iter_mut() {
            if previous.replace(v.word) != Some(v.word) {
                distinct += 1;
            }
            v.slot = distinct - 1;
        }
        visits.sort_unstable_by_key(|v| v.ordinal);
        // first is now the inverse map. All column owners are interchangeable.
        for i in 0..visits.len() {
            visits[visits[i].slot].first = i;
        }
        Some(Self {
            grid,
            storage: events,
            count,
            distinct,
        })
    }
    fn visits(&self) -> &[Visit] {
        &self.storage.as_ref()[..self.count]
    }
    pub fn metadata(&self) -> usize {
        size_of_val(self.storage.as_ref())
    }
    pub fn width(&self) -> usize {
        match self.grid {
            Grid::Indexed => ENTRIES * PATTERNS,
            Grid::Explicit => 2 * ENTRIES * PATTERNS,
        }
    }
    pub fn slots(&self) -> Option<usize> {
        self.distinct.checked_mul(self.width())
    }
    pub fn publish(&self, start: usize, out: &mut [i16]) -> Option<()> {
        let width = self.width();
        let first = match self.grid {
            Grid::Indexed => 0,
            Grid::Explicit => GRID_BYTES / GRID,
        };
        if start % width != 0
            || out.len() % width != 0
            || start.checked_add(out.len())? > self.slots()?
        {
            return None;
        }
        for (i, column) in out.chunks_exact_mut(width).enumerate() {
            let owner = self.visits()[start / width + i].first;
            let x = self.visits()[owner].word.to_le_bytes().map(|v| v as i8);
            populate::<false, true>(column, first, &x);
        }
        Some(())
    }
    pub fn matches(&self, grid: Grid, inputs: &[Activation<'_>]) -> bool {
        self.grid.bytes() == grid.bytes()
            && inputs.len() == self.count / CODES
            && inputs.iter().enumerate().all(|(k, x)| {
                x.scale.is_finite()
                    && x.codes
                        .as_chunks::<GRID>()
                        .0
                        .iter()
                        .enumerate()
                        .all(|(i, word)| {
                            self.visits()[k * CODES + i].word
                                == u32::from_le_bytes(word.map(|v| v as u8))
                        })
            })
    }
    /// Consume a disjoint row range. The host joins all writes before
    /// granting shared access to the populated table.
    pub fn fold(
        &self,
        table: &[i16],
        projection: Projection<'_>,
        scales: &[f32],
        start: usize,
        out: &mut [f32],
    ) -> Option<()> {
        self.fold_column(table, projection, scales, start, out, 1, 0)
    }
    /// Write one selected input in the provider's row-major interleaved
    /// destination. Neighbouring columns belong to different activations.
    pub fn fold_column(
        &self,
        table: &[i16],
        projection: Projection<'_>,
        scales: &[f32],
        start: usize,
        out: &mut [f32],
        stride: usize,
        column: usize,
    ) -> Option<()> {
        if column >= stride || out.len() % stride != 0 {
            return None;
        }
        let len = out.len() / stride;
        let key = projection.key;
        if key.grid().bytes() != self.grid.bytes()
            || key.blocks != self.count / CODES
            || key.blocks != scales.len()
            || start.checked_add(len)? > key.rows
            || table.len() != self.slots()?
        {
            return None;
        }
        let width = self.width();
        for dst in out.chunks_exact_mut(stride) {
            dst[column] = 0.;
        }
        for (k, &scale) in scales.iter().enumerate() {
            let roots = core::array::from_fn(|i| self.visits()[k * CODES + i].slot * width);
            let apply = |j: usize, w: f32, n: i32| {
                let j = j * stride + column;
                out[j] += (w * scale) * (n as f32);
                if k + 1 == key.blocks {
                    out[j] = self.grid.normalize(out[j])?;
                }
                Some(())
            };
            match projection.source {
                View::Resident(blocks) => {
                    let at = k * key.rows + start;
                    let rows = blocks.get(at..at + len)?;
                    match self.grid {
                        Grid::Indexed => {
                            prepared_rows::<{ ENTRIES * PATTERNS }>(rows, &roots, table, apply)?
                        }
                        Grid::Explicit => {
                            prepared_rows::<{ 2 * ENTRIES * PATTERNS }>(rows, &roots, table, apply)?
                        }
                    }
                }
                View::Encoded(bytes) => {
                    let pitch = self.grid.bytes() * key.blocks;
                    let m = Matrix {
                        grid: self.grid,
                        bytes: bytes.get(start * pitch..(start + len) * pitch)?,
                    };
                    match self.grid {
                        Grid::Indexed => indexed_rows::<false, { ENTRIES * PATTERNS }>(
                            m, pitch, k, &roots, table, apply,
                        )?,
                        Grid::Explicit => indexed_rows::<true, { 2 * ENTRIES * PATTERNS }>(
                            m, pitch, k, &roots, table, apply,
                        )?,
                    }
                }
            }
        }
        Some(())
    }
}

/// Compare equal-sized grants by measured restoration work per unit of
/// reuse distance. Unknown demand stays distinct from a disclosed consumer.
/// Elapsed distance is a lower bound on the next observed interval.
#[derive(Clone, Copy, Debug)]
pub struct Demand {
    pub preparation: u64,
    pub transport: u64,
    pub last: u64,
    pub interval: Option<core::num::NonZeroU64>,
    pub next: Option<u64>,
}
impl Demand {
    pub fn touch(&mut self, now: u64) -> Option<()> {
        if let Some(delta) = core::num::NonZeroU64::new(now.checked_sub(self.last)?) {
            self.interval = Some(delta);
        }
        self.last = now;
        self.next = None;
        Some(())
    }
    pub fn compare(self, other: Self, now: u64) -> Option<core::cmp::Ordering> {
        let quote = |d: Demand| {
            let age = now.checked_sub(d.last)?.checked_add(1)?;
            let distance = match d.next {
                Some(n) => n.checked_sub(now)?.checked_add(1)?,
                None => age.max(d.interval.map_or(age, |v| v.get())),
            };
            Some((
                d.next.is_some(),
                u128::from(d.preparation.checked_add(d.transport)?),
                u128::from(distance),
            ))
        };
        let (known, a, x) = quote(self)?;
        let (certain, b, y) = quote(other)?;
        Some(known.cmp(&certain).then_with(|| (a * y).cmp(&(b * x))))
    }
}
/// One measured set of alternatives for an admitted projection geometry.
/// All durations use the same clock. Construction is paid only once. A
/// stream of undisclosed consumers contributes no speculative credit.
#[derive(Clone, Copy, Debug)]
pub struct Economics {
    pub direct: u128,
    pub indexed: u128,
    pub prepared: u128,
    pub construction: u128,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Choice {
    Direct,
    Indexed,
    Borrow,
    Prepare,
}
#[derive(Default, Clone, Copy)]
pub struct Savings {
    credit: u128,
    last: Option<u64>,
}
impl Savings {
    /// Online rent-or-buy. Carry forward only demonstrated savings that
    /// could have survived intervening demand under the current grant.
    pub fn resolve(
        &mut self,
        prices: Economics,
        lookup: u128,
        resident: bool,
        now: u64,
        horizon: u64,
    ) -> Option<Choice> {
        let recent = match self.last {
            Some(last) => now.checked_sub(last)? <= horizon,
            None => false,
        };
        self.last = Some(now);
        if !recent || resident {
            self.credit = 0;
        }
        let indexed = prices.indexed.checked_add(lookup)?;
        let prepared = prices.prepared.checked_add(lookup)?;
        let rent = prices.direct.min(indexed);
        if prepared < rent {
            if resident {
                return Some(Choice::Borrow);
            }
            self.credit = self.credit.checked_add(rent - prepared)?;
            if self.credit > prices.construction {
                return Some(Choice::Prepare);
            }
        }
        Some(if indexed < prices.direct {
            Choice::Indexed
        } else {
            Choice::Direct
        })
    }
}
