use prism_products::dispatch::encode;
// Integer correction has one minimum per full group. Form the dual
// activation once, before any projection or expert consumes the packet.
pub type Group = (f32, [i8; LANES], Dual);
const _: () = {
    assert!(GROUP_SIZE * (-(i8::MIN as i32)) as usize <= i16::MAX as usize);
    assert!(LANES * (-(i8::MIN as i32)) as usize * FACTOR_MASK as usize <= i32::MAX as usize);
};
// These adapters unpack the decoder's generated activation ABI into the
// native register layout. Packing, tie handling and sums come from Prism.
pub fn symmetric(x: &[f32; Q8_WIDTH]) -> Packet {
    let mut packet = [0u8; Q8_BYTES];
    encode::symmetric(x, &mut packet, |v| {
        let d = half::f16::from_f32(v);
        d.is_finite().then_some(d.to_bits())
    })
    .expect("invalid symmetric activation");
    (
        scale(&packet),
        core::array::from_fn(|i| packet[HALF_BYTES + i] as i8),
    )
}
pub fn grouped(x: &[f32; LANES]) -> Group {
    const HEAD: usize = size_of::<f32>();
    let mut packet = [0u8; HEAD + LANES + size_of::<[i16; SUMS]>()];
    encode::grouped::<LANES, SUMS>(x, &mut packet).expect("invalid grouped activation");
    let d = f32::from_le_bytes(packet[..HEAD].try_into().unwrap());
    let codes = core::array::from_fn(|i| packet[HEAD + i] as i8);
    let sums = packet[HEAD + LANES..].as_chunks::<{ size_of::<i16>() }>().0;
    (
        d,
        codes,
        dual(core::array::from_fn(|i| i16::from_le_bytes(sums[i]))),
    )
}
#[cfg(not(target_os = "none"))]
pub fn group(scale: f32, codes: [i8; LANES]) -> Group {
    let sums = codes.as_chunks::<GROUP_SIZE>().0;
    (
        scale,
        codes,
        dual(core::array::from_fn(|j| {
            sums[j].iter().map(|&v| i16::from(v)).sum()
        })),
    )
}

// One addressed block, any number of independent activation packets.
// Preparation depends only on the verified bytes. Nothing floating point
// may be combined across packets or moved across block boundaries.
const _: () = assert!(GROUP_SIZE == 2 * V && SUMS == H && PARTS == SUMS * 2);

// Physical instructions expose a typed observation. Only the linked
// transition may change the accumulator or produce a numerical result.
pub trait Basis: Sized {
    type Input;
    type Atom;
    const BYTES: usize;
    const GRID_GROUPS: usize = 0;
    fn prepare(b: &[u8]) -> Self;
    fn observe(&self, input: &Self::Input) -> Self::Atom;
    #[inline(always)]
    fn direct(b: &[u8], x: &Self::Input) -> Self::Atom {
        Self::prepare(b).observe(x)
    }
    #[inline(always)]
    fn paired(b: &[u8], x: [&Self::Input; 2]) -> [Self::Atom; 2] {
        let w = Self::prepare(b);
        x.map(|a| w.observe(a))
    }
}
pub trait Reduction {
    type Atom;
    type Sum: Copy + Default;
    fn step(old: Self::Sum, next: Self::Atom) -> Self::Sum;
    fn finish(sum: Self::Sum) -> f32;
}
pub struct Contraction<B, L, const WIDTH: usize>(B, core::marker::PhantomData<L>);
impl<B: Basis, L: Reduction<Atom = B::Atom>, const WIDTH: usize> Coefficients
    for Contraction<B, L, WIDTH>
{
    type Input = B::Input;
    type Sum = L::Sum;
    const BYTES: usize = B::BYTES;
    const LANES: usize = WIDTH;
    const GRID_GROUPS: usize = B::GRID_GROUPS;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        Self(B::prepare(b), core::marker::PhantomData)
    }
    #[inline(always)]
    fn apply(&self, acc: &mut Self::Sum, x: &Self::Input) {
        *acc = L::step(*acc, self.0.observe(x));
    }
    #[inline(always)]
    fn direct(b: &[u8], acc: &mut Self::Sum, x: &Self::Input) {
        *acc = L::step(*acc, B::direct(b, x));
    }
    #[inline(always)]
    fn paired(b: &[u8], acc: &mut [Self::Sum; 2], x: [&Self::Input; 2]) {
        for (a, value) in acc.iter_mut().zip(B::paired(b, x)) {
            *a = L::step(*a, value);
        }
    }
    #[inline(always)]
    fn finish(acc: Self::Sum) -> f32 {
        L::finish(acc)
    }
}

pub trait Coefficients: Sized {
    const LANES: usize;
    type Input;
    type Sum: Copy + Default;
    const BYTES: usize;
    const GRID_GROUPS: usize = 0;
    fn prepare(b: &[u8]) -> Self;
    fn apply(&self, acc: &mut Self::Sum, input: &Self::Input);
    // One consumer can keep the verified unit borrowed for its entire use.
    #[inline(always)]
    fn direct(b: &[u8], sum: &mut Self::Sum, input: &Self::Input) {
        Self::prepare(b).apply(sum, input)
    }
    // Two independent reductions can share a live coefficient without
    // putting it in scratch. Larger sets still prepare each block once.
    #[inline(always)]
    fn paired(b: &[u8], sums: &mut [Self::Sum; 2], x: [&Self::Input; 2]) {
        let w = Self::prepare(b);
        w.apply(&mut sums[0], x[0]);
        w.apply(&mut sums[1], x[1]);
    }
    fn finish(acc: Self::Sum) -> f32;
}

// The single-consumer specialization lets LLVM keep the coefficients in
// registers. With multiple consumers there is one accumulator per packet,
// reused across rows. No materialized copy of the matrix or row is needed.
#[inline(always)]
pub fn contract<C: Coefficients>(row: &[u8], inputs: &[&[C::Input]], sums: &mut [C::Sum]) {
    assert_eq!(inputs.len(), sums.len());
    assert_eq!(row.len() % C::BYTES, 0);
    let blocks = row.chunks_exact(C::BYTES);
    if let [single] = inputs {
        assert_eq!(blocks.len(), single.len());
        let mut acc = C::Sum::default();
        for (b, x) in blocks.zip(*single) {
            C::direct(b, &mut acc, x);
        }
        sums[0] = acc;
    } else if let [a, b] = inputs {
        assert_eq!(blocks.len(), a.len());
        assert_eq!(blocks.len(), b.len());
        let mut pair = [C::Sum::default(); 2];
        for ((block, x), y) in blocks.zip(*a).zip(*b) {
            C::paired(block, &mut pair, [x, y]);
        }
        sums.copy_from_slice(&pair);
    } else {
        sums.fill(C::Sum::default());
        for (i, b) in blocks.enumerate() {
            let block = C::prepare(b);
            for (s, x) in sums.iter_mut().zip(inputs) {
                block.apply(s, &x[i]);
            }
        }
    }
}

#[allow(unused_parens)]
mod instruction {
    use super::*;
    include!("../.local/system/fields.rs");
}
use instruction::*;
pub struct Eight(f32, Pair);
impl Basis for Eight {
    type Input = Packet;
    type Atom = (f32, f32, i32);
    const BYTES: usize = Q8_BYTES;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        let (d, values) = symmetric_views(b);
        Self(scale(d), pair(values))
    }
    #[inline(always)]
    fn observe(&self, (d, x): &Packet) -> Self::Atom {
        (self.0, *d, product(self.1, x))
    }
}

#[path = "partial.rs"]
mod partial;
pub use partial::{Bound, Terms};

pub trait ResidueInput {
    type Header: Default;
    fn header(minima: [u8; SUMS]) -> Self::Header;
    fn group(&self) -> &Group;
    fn minimum(&self, header: &Self::Header) -> i32;
}
impl ResidueInput for Group {
    type Header = Minima;
    #[inline(always)]
    fn header(minima: [u8; SUMS]) -> Self::Header {
        pack_minima(minima)
    }
    #[inline(always)]
    fn group(&self) -> &Group {
        self
    }
    #[inline(always)]
    fn minimum(&self, header: &Self::Header) -> i32 {
        correction(header, &self.2)
    }
}

// The integer basis has one observation per ordered residue. Only an
// affine input has a minimum and a correction coordinate.
#[inline(always)]
fn planes<const KIND: u32>(b: &[u8]) -> [Pair; SUMS] {
    core::array::from_fn(|g| core::array::from_fn(|i| coefficients::<KIND>(b, g, i)))
}

pub struct Signed<const KIND: u32> {
    scale: f32,
    weights: [Pair; SUMS],
    factors: [[i16; 2]; SUMS],
}
impl<const KIND: u32> Basis for Signed<KIND> {
    type Input = Group;
    type Atom = (f32, f32, [i32; SUMS]);
    const BYTES: usize = Encoding::SignedSix.bytes();
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        let (factors, d) = signed_views(b);
        Self {
            weights: planes::<KIND>(b),
            scale: scale(d),
            factors: core::array::from_fn(|g| {
                core::array::from_fn(|i| i16::from(factors[2 * g + i] as i8))
            }),
        }
    }
    #[inline(always)]
    fn observe(&self, (d, x, _): &Group) -> Self::Atom {
        (
            self.scale,
            *d,
            residues::<KIND>(&self.weights, &self.factors, x),
        )
    }
}

pub struct Affine<const KIND: u32, I: ResidueInput = Group> {
    scale: f32,
    minimum: f32,
    weights: [Pair; SUMS],
    factors: [[i16; 2]; SUMS],
    minima: I::Header,
}
impl<const KIND: u32, I: ResidueInput> Basis for Affine<KIND, I> {
    type Input = I;
    type Atom = (f32, f32, [i32; SUMS], f32, i32);
    const BYTES: usize = generated::affine_bytes(KIND);
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        let (scale, minimum) = affine_views::<KIND>(b);
        let pairs: [_; SUMS] = core::array::from_fn(|g| affine_pair::<KIND>(b, g));
        Self {
            scale,
            minimum,
            weights: planes::<KIND>(b),
            factors: pairs.map(|(factor, _)| [factor; 2]),
            minima: I::header(pairs.map(|(_, m)| m)),
        }
    }
    #[inline(always)]
    fn observe(&self, input: &I) -> Self::Atom {
        let (d, x, _) = input.group();
        (
            self.scale,
            *d,
            residues::<KIND>(&self.weights, &self.factors, x),
            self.minimum,
            input.minimum(&self.minima),
        )
    }
}

// Grid code and sign are independent coordinates. All projections and
// experts address the same magnitudes and the same byte-wide sign actions.
// The SDK already checks that every magnitude fits in a signed byte.
const SIGN_LANES: usize = u8::BITS as usize;
const _: () = assert!(V == 2 * SIGN_LANES && SIGN_LANES == 2 * VECTOR);
pub const DICTIONARY_BYTES: usize =
    GRID_BYTES + core::mem::size_of_val(&NEGATE) + core::mem::size_of_val(&PARITY);
#[inline(always)]
pub(crate) fn signed_lanes<const EXPLICIT: bool>(
    codes: [usize; V / VECTOR],
    signs: [u8; V / SIGN_LANES],
) -> Lane {
    let values = codes.map(magnitude);
    let masks = signs.map(|s| {
        if EXPLICIT {
            NEGATE[usize::from(s)]
        } else {
            PARITY[usize::from(s)]
        }
    });
    negate(values.as_flattened(), masks.as_flattened())
}

pub struct Dictionary<const EXPLICIT: bool> {
    scale: f32,
    groups: [(Pair, i32); SUMS],
}
impl<const EXPLICIT: bool> Dictionary<EXPLICIT> {
    const GRID: Grid = if EXPLICIT {
        Grid::Explicit
    } else {
        Grid::Indexed
    };
    // A grid address names the signed lanes and its exact integer factor.
    // Visiting the encoded group constructs no independent weight matrix.
    #[inline(always)]
    fn coordinates(
        b: &[u8],
        g: usize,
    ) -> ([[usize; V / VECTOR]; GROUP_SIZE / V], [u8; GRID_MASKS], i32) {
        let (codes, signs, factor) = grid_coordinates::<EXPLICIT>(b, g);
        let indices = core::array::from_fn(|i| codes.as_chunks::<{ V / VECTOR }>().0[i]);
        (indices, signs, factor)
    }
    #[inline(always)]
    fn group(b: &[u8], g: usize) -> (Pair, i32) {
        let (indices, signs, factor) = Self::coordinates(b, g);
        let weights = core::array::from_fn(|i| {
            signed_lanes::<EXPLICIT>(indices[i], signs.as_chunks::<{ V / SIGN_LANES }>().0[i])
        });
        (weights, factor)
    }
}
impl<const EXPLICIT: bool> Basis for Dictionary<EXPLICIT> {
    type Input = Group;
    type Atom = (f32, f32, i32);
    const BYTES: usize = Self::GRID.bytes();
    const GRID_GROUPS: usize = SUMS;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        let groups = core::array::from_fn(|g| Self::group(b, g));
        Self {
            scale: grid_scale::<EXPLICIT>(b),
            groups,
        }
    }
    #[inline(always)]
    fn observe(&self, (d, x, _): &Group) -> Self::Atom {
        (self.scale, *d, grid_product(self.groups.iter().copied(), x))
    }
    #[inline(always)]
    fn direct(b: &[u8], (d, x, _): &Group) -> Self::Atom {
        let exact = grid_product((0..SUMS).map(|g| Self::group(b, g)), x);
        (grid_scale::<EXPLICIT>(b), *d, exact)
    }
    #[inline(always)]
    fn paired(b: &[u8], x: [&Group; 2]) -> [Self::Atom; 2] {
        let scale = grid_scale::<EXPLICIT>(b);
        let mut exact = [0i32; 2];
        for g in 0..SUMS {
            let (w, factor) = Self::group(b, g);
            for (i, p) in x.iter().enumerate() {
                let codes = &p.1.as_chunks::<GROUP_SIZE>().0[g];
                exact[i] += product(w, codes) * factor;
            }
        }
        core::array::from_fn(|i| (scale, x[i].0, exact[i]))
    }
}

#[allow(non_camel_case_types)]
mod generated {
    use super::*;
    include!("../.local/system/rows.rs");
}
pub use generated::*;
