// Each signed grid value identifies one function on the finite Q8 domain.
// Compile its entire image once. The activation supplies the second index.
// The grid's odd group multiplier is applied only to the exact integer sum.
const SYMBOLS: usize = {
    let mut seen = [false; ENTRIES];
    let mut count = 0;
    let mut i = 0;
    while i < SIGNS {
        let magnitude = TABLES[i] as i8;
        let mut polarity = 0;
        while polarity < 2 {
            let v = if polarity == 0 { magnitude } else { -magnitude } as u8 as usize;
            if !seen[v] {
                seen[v] = true;
                count += 1;
            }
            polarity += 1;
        }
        i += 1;
    }
    count
};
const ALPHABET: [i8; SYMBOLS] = {
    let mut alphabet = [0; SYMBOLS];
    let mut seen = [false; ENTRIES];
    let mut i = 0;
    let mut n = 0;
    while i < SIGNS {
        let value = TABLES[i] as i8;
        let mut polarity = 0;
        while polarity < 2 {
            let v = if polarity == 0 { value } else { -value };
            if !seen[v as u8 as usize] {
                seen[v as u8 as usize] = true;
                alphabet[n] = v;
                n += 1;
            }
            polarity += 1;
        }
        i += 1;
    }
    alphabet
};
static PRODUCTS: [[i16; ENTRIES]; SYMBOLS] = {
    let mut products = [[0; ENTRIES]; SYMBOLS];
    let mut s = 0;
    while s < SYMBOLS {
        let mut x = 0;
        while x < ENTRIES {
            products[s][x] = ALPHABET[s] as i16 * x as u8 as i8 as i16;
            x += 1;
        }
        s += 1;
    }
    products
};
static SYMBOL_GRID: [[[u8; GRID]; PATTERNS]; VECTORS] = {
    let mut symbols = [[[0; GRID]; PATTERNS]; VECTORS];
    let mut code = 0;
    let mut index = [0; ENTRIES];
    let mut rank = 0;
    while rank < SYMBOLS {
        index[ALPHABET[rank] as u8 as usize] = rank as u8;
        rank += 1;
    }
    while code < VECTORS {
        let mut mask = 0;
        while mask < PATTERNS {
            let mut j = 0;
            while j < GRID {
                let v = SIGNED[code][mask][j];
                symbols[code][mask][j] = index[v as u8 as usize];
                j += 1;
            }
            mask += 1;
        }
        code += 1;
    }
    symbols
};

pub struct Substitution {
    scale: f32,
    symbols: [[u8; GROUP]; SUMS],
    coordinates: [u16; CODES],
    factors: [u8; SUMS],
}

impl Substitution {
    pub const DICTIONARY_BYTES: usize =
        core::mem::size_of_val(&PRODUCTS) + core::mem::size_of_val(&SYMBOL_GRID);

    pub fn prepare(grid: Grid, block: &[u8]) -> Option<Self> {
        if block.len() != grid.bytes() {
            return None;
        }
        let scale = half(block)?;
        let (codes, aux) = block[HALF..].split_at(CODES);
        let mut symbols = [[0; GROUP]; SUMS];
        let mut coordinates = [0; CODES];
        let mut factors = [0; SUMS];
        for (g, dst) in symbols.iter_mut().enumerate() {
            let (base, upper, mask, factor) = match grid {
                Grid::Indexed => {
                    let word = u32::from_le_bytes(aux.as_chunks::<GRID>().0[g]);
                    let signs: [u8; GROUP_MASKS] = core::array::from_fn(|i| {
                        TABLES[SIGNS + ((word as usize >> (i * SELECTOR)) & (ENTRIES / 2 - 1))]
                    });
                    (0, 0, signs, (word >> (u32::BITS - NIBBLE as u32)) as u8)
                }
                Grid::Explicit => {
                    let (high, tail) = aux.split_at(SUMS);
                    let (signs, multipliers) = tail.split_at(SUMS * GROUP_MASKS);
                    (
                        GRID_BYTES / GRID,
                        high[g],
                        signs.as_chunks::<GROUP_MASKS>().0[g],
                        (multipliers[g / 2] >> ((g % 2) * NIBBLE)) & LOW,
                    )
                }
            };
            factors[g] = 1 + 2 * factor;
            for (j, lanes) in dst.as_chunks_mut::<GRID>().0.iter_mut().enumerate() {
                let code = usize::from(codes[g * GROUP_CODES + j])
                    + ENTRIES * usize::from((upper >> j) & 1);
                let signs = mask[j / 2] >> ((j % 2) * GRID);
                coordinates[g * GROUP_CODES + j] =
                    ((base + code) * PATTERNS + (usize::from(signs) & (PATTERNS - 1))) as u16;
                *lanes = SYMBOL_GRID[base + code][usize::from(signs) & (PATTERNS - 1)];
            }
        }
        Some(Self {
            scale,
            symbols,
            coordinates,
            factors,
        })
    }

    #[inline]
    pub fn term(&self, scale: f32, input: &[i8; LANES]) -> f32 {
        const {
            assert!(
                (LANES as i64) * (i8::MIN as i64) * (i8::MIN as i64) * (1 + 2 * LOW as i64)
                    <= i32::MAX as i64
            );
        }
        let mut total = 0i32;
        for ((symbols, x), factor) in self
            .symbols
            .iter()
            .zip(input.chunks_exact(GROUP))
            .zip(self.factors)
        {
            let mut group = 0i32;
            for (&s, &v) in symbols.iter().zip(x) {
                group += i32::from(PRODUCTS[s as usize][v as u8 as usize]);
            }
            total += group * i32::from(factor);
        }
        (self.scale * scale) * (total as f32)
    }
}
// A compact, reversible coordinate in the signed grid program. The high
// tag identifies a four-lane or two-lane term. No source pointer, layer,
// graph node, multiplier or float scale participates in this integer key.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Hash, Ord, PartialOrd)]
pub struct Contribution(u64);

pub trait Consequences {
    fn resolve(&self, view: Contribution, build: impl FnOnce() -> i16) -> i16;
}

impl Contribution {
    pub fn coordinate(self) -> u64 {
        self.0
    }

    fn paired(symbols: &[u8], x: &[i8]) -> Self {
        let key = u32::from_le_bytes([symbols[0], symbols[1], x[0] as u8, x[1] as u8]);
        Self(u64::from(key))
    }
    fn signed(rank: u16, x: &[i8; GRID]) -> Self {
        let word = u32::from_le_bytes(x.map(|v| v as u8));
        Self(((u64::from(rank) + 1) << u32::BITS) | u64::from(word))
    }
}

const _: () = {
    // All coordinates, one validity bit and the signed integer result fit
    // together. A reader can never observe a partial publication.
    assert!(VECTORS * PATTERNS < (1 << (u16::BITS - 1)));
    let mut i = 0;
    while i < SIGNS {
        assert!(TABLES[i] as usize * GRID * (1 << (i8::BITS - 1)) <= i16::MAX as usize);
        i += 1;
    }
};

// Physical slots are supplied by the provider and shared across all
// compatible views. An address is always compared in full, never by hash.
#[cfg(target_has_atomic = "64")]
#[repr(transparent)]
pub struct Published(core::sync::atomic::AtomicU64);

#[cfg(target_has_atomic = "64")]
impl Published {
    pub const fn empty() -> Self {
        Self(core::sync::atomic::AtomicU64::new(0))
    }
}

#[cfg(target_has_atomic = "64")]
impl Consequences for [Published] {
    #[inline]
    fn resolve(&self, view: Contribution, build: impl FnOnce() -> i16) -> i16 {
        use core::sync::atomic::Ordering::{AcqRel, Acquire};
        let key = view.coordinate();
        let tag = (key << u16::BITS) | (1u64 << (u64::BITS - 1));
        // Use separate levels sized by their fan-out. A producer can only
        // request smaller operands so a wait can never close a cycle.
        let roots = self.len() / (1 + GRID / 2);
        assert!(roots > 0);
        let level = if key >> u32::BITS == 0 {
            &self[roots..]
        } else {
            &self[..roots]
        };
        let folded = key ^ (key >> u32::BITS);
        let cell = &level[(folded ^ (folded >> u16::BITS)) as usize % level.len()].0;
        // Zero denotes empty. A nonzero word without the validity bit
        // denotes a producer. Only its owner can publish the result.
        let valid = 1u64 << (u64::BITS - 1);
        loop {
            let old = cell.load(Acquire);
            if old >> u16::BITS == tag >> u16::BITS {
                return old as i16;
            }
            if old != 0 && old & valid == 0 {
                core::hint::spin_loop();
                continue;
            }
            if cell
                .compare_exchange_weak(old, (tag ^ valid) | 1, AcqRel, Acquire)
                .is_ok()
            {
                let result = build();
                cell.store(
                    tag | u64::from(result as u16),
                    core::sync::atomic::Ordering::Release,
                );
                return result;
            }
        }
    }
}

impl Substitution {
    #[inline]
    pub fn resolve(
        &self,
        scale: f32,
        input: &[i8; LANES],
        bank: &(impl Consequences + ?Sized),
    ) -> f32 {
        let mut integer = 0i32;
        for (g, (xs, ids)) in input
            .as_chunks::<GROUP>()
            .0
            .iter()
            .zip(self.coordinates.as_chunks::<GROUP_CODES>().0)
            .enumerate()
        {
            let mut group = 0i32;
            for (x, &rank) in xs.as_chunks::<GRID>().0.iter().zip(ids) {
                let value = bank.resolve(Contribution::signed(rank, x), || {
                    let rank = usize::from(rank);
                    let symbols = &SYMBOL_GRID[rank / PATTERNS][rank % PATTERNS];
                    let mut sum = 0i16;
                    for (pair, y) in symbols.chunks_exact(GRID / 2).zip(x.chunks_exact(GRID / 2)) {
                        sum += bank.resolve(Contribution::paired(pair, y), || {
                            PRODUCTS[pair[0] as usize][y[0] as u8 as usize]
                                + PRODUCTS[pair[1] as usize][y[1] as u8 as usize]
                        });
                    }
                    sum
                });
                group += i32::from(value);
            }
            integer += group * i32::from(self.factors[g]);
        }
        (self.scale * scale) * (integer as f32)
    }
}
