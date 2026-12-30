use prism_products::dispatch::{encode, reduce};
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

pub trait Coefficients: Sized {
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

pub struct Eight(f32, Pair);
impl Coefficients for Eight {
    type Input = Packet;
    type Sum = f32;
    const BYTES: usize = Q8_BYTES;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        Self(scale(b), pair(&b[HALF_BYTES..]))
    }
    #[inline(always)]
    fn apply(&self, sum: &mut f32, (d, x): &Packet) {
        *sum = reduce::scaled(*sum, self.0, *d, product(self.1, x));
    }
    #[inline(always)]
    fn finish(sum: f32) -> f32 {
        reduce::direct(sum)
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

pub struct Residues<const KIND: u32, I: ResidueInput = Group> {
    scale: f32,
    minimum: f32,
    weights: [Pair; SUMS],
    factors: [[i16; 2]; SUMS],
    minima: I::Header,
}
impl<const KIND: u32, I: ResidueInput> Coefficients for Residues<KIND, I> {
    type Input = I;
    type Sum = (f32, [f32; SUMS]);
    const BYTES: usize = match KIND {
        Q4_K => Encoding::AffineFour.bytes(),
        Q5_K => Encoding::AffineFive.bytes(),
        Q6_K => Encoding::SignedSix.bytes(),
        _ => panic!("unsupported residue encoding"),
    };
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        if KIND == Q6_K {
            const PLANES: usize = SUMS / 2;
            let (low, tail) = b.split_at(LOW_STORAGE);
            let (high, factors) = tail.split_at(HIGH_STORAGE * 2);
            let weights = core::array::from_fn(|g| {
                let bank = g / PLANES;
                let plane = g % PLANES;
                let start = (bank * (PLANES / 2) + plane % 2) * GROUP_SIZE;
                core::array::from_fn(|i| {
                    six_bits(
                        &low[start + i * V..],
                        &high[bank * GROUP_SIZE + i * V..],
                        plane,
                    )
                })
            });
            Self {
                weights,
                scale: scale(&factors[PARTS..]),
                minimum: 0.,
                factors: core::array::from_fn(|g| {
                    [
                        i16::from(factors[2 * g] as i8),
                        i16::from(factors[2 * g + 1] as i8),
                    ]
                }),
                minima: I::Header::default(),
            }
        } else {
            let (header, low) = b.split_at(b.len() - LOW_STORAGE);
            let (factors, plane) = header[2 * HALF_BYTES..].split_at(SCALE_BYTES);
            let mut factor_pairs = [[0; 2]; SUMS];
            let mut minima = [0; SUMS];
            let weights = core::array::from_fn(|g| {
                let j = g % (SUMS / 2);
                let a = factors[j];
                let m = factors[SUMS / 2 + j];
                let c = factors[SUMS + j];
                let (factor, min) = if g < SUMS / 2 {
                    (a & FACTOR_MASK, m & FACTOR_MASK)
                } else {
                    (
                        (c & MASK) | ((a >> FACTOR_BITS) << NIB),
                        (c >> NIB) | ((m >> FACTOR_BITS) << NIB),
                    )
                };
                factor_pairs[g] = [factor.into(); 2];
                minima[g] = min;
                let start = g / 2 * GROUP_SIZE;
                core::array::from_fn(|i| {
                    affine_bits::<KIND>(&low[start + i * V..], plane, i * V, g)
                })
            });
            Self {
                weights,
                factors: factor_pairs,
                minima: I::header(minima),
                scale: scale(b),
                minimum: scale(&b[HALF_BYTES..]),
            }
        }
    }
    #[inline(always)]
    fn apply(&self, (total, acc): &mut Self::Sum, input: &I) {
        let (d, x, _) = input.group();
        let partial = residues::<KIND>(&self.weights, &self.factors, x);
        for (v, a) in acc.iter_mut().zip(partial) {
            *v = reduce::residue(*v, self.scale, *d, a);
        }
        if KIND != Q6_K {
            let corr = input.minimum(&self.minima);
            *total = reduce::correct(*total, self.minimum, *d, corr);
        }
    }
    #[inline(always)]
    fn finish((total, acc): Self::Sum) -> f32 {
        if KIND == Q6_K {
            reduce::signed(acc)
        } else {
            reduce::affine(total, acc)
        }
    }
}

// Grid code and sign are independent coordinates. All projections and
// experts address the same magnitudes and the same byte-wide sign actions.
// The SDK already checks that every magnitude fits in a signed byte.
const SIGN_LANES: usize = u8::BITS as usize;
const _: () = assert!(V == 2 * SIGN_LANES && SIGN_LANES == 2 * VECTOR);
pub const DICTIONARY_BYTES: usize =
    GRID_BYTES + core::mem::size_of_val(&NEGATE) + core::mem::size_of_val(&PARITY);
static NEGATE: [[u8; SIGN_LANES]; 1 << SIGN_LANES] = {
    let mut table = [[0; SIGN_LANES]; 1 << SIGN_LANES];
    let mut i = 0;
    while i < table.len() {
        let mut j = 0;
        while j < SIGN_LANES {
            table[i][j] = if i & (1 << j) == 0 { 0 } else { u8::MAX };
            j += 1;
        }
        i += 1;
    }
    table
};

// Compose the SDK parity map and sign action at compile time. Every
// expert and every projection refers to the same immutable actions.
static PARITY: [[u8; SIGN_LANES]; 1 << SIGN_BITS] = {
    let mut table = [[0; SIGN_LANES]; 1 << SIGN_BITS];
    let mut i = 0;
    while i < table.len() {
        table[i] = NEGATE[sign(i) as usize];
        i += 1;
    }
    table
};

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
        const PER: usize = GROUP_SIZE / VECTOR;
        let (codes, aux) = b[HALF_BYTES..].split_at(GRID_CODES);

        let (bank, upper, signs, factor) = if EXPLICIT {
            let (high, tail) = aux.split_at(SUMS);
            let (masks, factors) = tail.split_at(SUMS * GRID_MASKS);
            (
                BANK,
                high[g],
                masks.as_chunks::<GRID_MASKS>().0[g],
                (factors[g / 2] >> ((g % 2) * NIB)) & MASK,
            )
        } else {
            let word = u32::from_le_bytes(aux.as_chunks::<VECTOR>().0[g]);
            let signs: [u8; GRID_MASKS] = core::array::from_fn(|j| {
                ((word >> (j * SIGN_BITS)) & ((1 << SIGN_BITS) - 1)) as u8
            });
            (0, 0, signs, (word >> (u32::BITS - NIB as u32)) as u8)
        };
        let group = &codes.as_chunks::<PER>().0[g];
        let indices = core::array::from_fn(|i| {
            core::array::from_fn(|lane| {
                let j = i * (V / VECTOR) + lane;
                bank + usize::from(group[j]) + BANK * usize::from((upper >> j) & 1)
            })
        });
        (indices, signs, 1 + 2 * i32::from(factor))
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
impl<const EXPLICIT: bool> Coefficients for Dictionary<EXPLICIT> {
    type Input = Group;
    type Sum = f32;
    const BYTES: usize = Self::GRID.bytes();
    const GRID_GROUPS: usize = SUMS;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        let groups = core::array::from_fn(|g| Self::group(b, g));
        Self {
            scale: scale(b),
            groups,
        }
    }
    #[inline(always)]
    fn apply(&self, sum: &mut f32, (d, x, _): &Group) {
        // ISA-specific integer reductions end at the same scale boundary.
        let s = grid_product(self.groups.iter().copied(), x);
        *sum = reduce::scaled(*sum, self.scale, *d, s);
    }
    #[inline(always)]
    fn direct(b: &[u8], sum: &mut f32, (d, x, _): &Group) {
        let exact = grid_product((0..SUMS).map(|g| Self::group(b, g)), x);
        *sum = reduce::scaled(*sum, scale(b), *d, exact);
    }
    #[inline(always)]
    fn paired(b: &[u8], acc: &mut [f32; 2], x: [&Group; 2]) {
        let scale = scale(b);
        let mut exact = [0i32; 2];
        for g in 0..SUMS {
            let (w, factor) = Self::group(b, g);
            for (i, p) in x.iter().enumerate() {
                let codes = &p.1.as_chunks::<GROUP_SIZE>().0[g];
                exact[i] += product(w, codes) * factor;
            }
        }
        for i in 0..x.len() {
            acc[i] = reduce::scaled(acc[i], scale, x[i].0, exact[i]);
        }
    }
    #[inline(always)]
    fn finish(sum: f32) -> f32 {
        let value = if EXPLICIT {
            reduce::direct(sum)
        } else {
            reduce::indexed(sum)
        };
        assert!(value.is_finite(), "nonfinite IQ3");
        value
    }
}
