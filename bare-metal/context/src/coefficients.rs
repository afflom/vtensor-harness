// One addressed block, any number of independent activation packets.
// Preparation depends only on the verified bytes. Nothing floating point
// may be combined across packets or moved across block boundaries.
const _: () = assert!(GROUP_SIZE == 2 * V && SUMS == H && PARTS == SUMS * 2);

pub trait Coefficients: Sized {
    type Input;
    type Sum: Copy + Default;
    const BYTES: usize;
    fn prepare(b: &[u8]) -> Self;
    fn apply(&self, acc: &mut Self::Sum, input: &Self::Input);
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
            C::prepare(b).apply(&mut acc, x);
        }
        sums[0] = acc;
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
        *sum += (self.0 * d) * product(self.1, x) as f32;
    }
    #[inline(always)]
    fn finish(sum: f32) -> f32 {
        sum
    }
}

pub struct Residues<const KIND: u32> {
    scale: f32,
    minimum: f32,
    weights: [Pair; SUMS],
    factors: [[i16; 2]; SUMS],
    minima: [u8; SUMS],
}
impl<const KIND: u32> Coefficients for Residues<KIND> {
    type Input = Group;
    type Sum = (f32, [f32; SUMS]);
    const BYTES: usize = match KIND {
        12 => Encoding::AffineFour.bytes(),
        13 => Encoding::AffineFive.bytes(),
        14 => Encoding::SignedSix.bytes(),
        _ => panic!("unsupported residue encoding"),
    };
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        if KIND == 14 {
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
                minima: [0; SUMS],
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
                minima,
                scale: scale(b),
                minimum: scale(&b[HALF_BYTES..]),
            }
        }
    }
    #[inline(always)]
    fn apply(&self, (total, acc): &mut Self::Sum, (d, x, sums): &Group) {
        let partial = residues::<KIND>(&self.weights, &self.factors, x);
        let mul = self.scale * d;
        for (v, a) in acc.iter_mut().zip(partial) {
            *v += mul * a as f32;
        }
        if KIND != 14 {
            let mut corr = 0i32;
            for (m, pair) in self.minima.iter().zip(sums.as_chunks::<2>().0) {
                corr += i32::from(*m) * (i32::from(pair[0]) + i32::from(pair[1]));
            }
            *total -= (self.minimum * d) * corr as f32;
        }
    }
    #[inline(always)]
    fn finish((total, acc): Self::Sum) -> f32 {
        acc.into_iter().fold(total, |a, b| a + b)
    }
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
}
impl<const EXPLICIT: bool> Coefficients for Dictionary<EXPLICIT> {
    type Input = Group;
    type Sum = f32;
    const BYTES: usize = Self::GRID.bytes();
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        const PER: usize = GROUP_SIZE / VECTOR;
        let (codes, aux) = b[HALF_BYTES..].split_at(GRID_CODES);
        let groups = core::array::from_fn(|g| {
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
                    sign(((word as usize) >> (j * SIGN_BITS)) & (BANK / 2 - 1))
                });
                (0, 0, signs, (word >> (u32::BITS - NIB as u32)) as u8)
            };
            let weights = core::array::from_fn(|i| {
                let vectors: [[i8; VECTOR]; V / VECTOR] = core::array::from_fn(|lane| {
                    let j = i * (V / VECTOR) + lane;
                    let code = bank
                        + usize::from(codes[g * PER + j])
                        + BANK * usize::from((upper >> j) & 1);
                    let bits = (signs[j / 2] >> ((j % 2) * VECTOR)) & MASK;
                    signed(code, bits.into())
                });
                load(vectors.as_flattened())
            });
            (weights, 1 + 2 * i32::from(factor))
        });
        Self {
            scale: scale(b),
            groups,
        }
    }
    #[inline(always)]
    fn apply(&self, sum: &mut f32, (d, x, _): &Group) {
        let mut s = 0;
        for (&(w, factor), a) in self.groups.iter().zip(x.as_chunks::<GROUP_SIZE>().0) {
            s += product(w, a) * factor;
        }
        *sum += (self.scale * d) * s as f32;
    }
    #[inline(always)]
    fn finish(sum: f32) -> f32 {
        Self::GRID.normalize(sum).expect("nonfinite IQ3")
    }
}
