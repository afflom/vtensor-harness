// Quotient the signed grid by ordered two-lane contributions. A code,
// sign selector, expert, group factor and block scale are NOT pair keys.
use super::*;
use alloc::{boxed::Box, vec::Vec};

const RADIX: usize = MASK as usize + 1;
const DOMAIN: usize = RADIX * RADIX;
const CODES: usize = GRID_BYTES / VECTOR;
const PAIRS: usize = GROUP_SIZE / 2;
const _: () = {
    assert!(DOMAIN == 1 << u8::BITS && VECTOR == 2 * 2);
    assert!(2 * -(i8::MIN as i32) * i8::MAX as i32 <= i16::MAX as i32);
    assert!(
        LANES as i64 * i8::MIN as i64 * i8::MIN as i64 * (2 * MASK as i64 + 1) <= i32::MAX as i64
    );
};

// Derive ranks from the actual sealed SDK grid, including its nonuniform
// magnitudes. An incompatible alphabet fails the build.
const fn alphabet(start: usize, end: usize) -> [i8; RADIX] {
    let mut values = [0; RADIX];
    let mut n = 0;
    let mut code = start;
    while code < end {
        let v = signed(code, 0);
        let mut j = 0;
        while j < VECTOR {
            let mut k = 0;
            while k < n && values[k] != v[j] {
                k += 1;
            }
            if k == n {
                assert!(v[j] > 0);
                values[n] = v[j];
                values[n + 1] = -v[j];
                n += 2;
            }
            j += 1;
        }
        code += 1;
    }
    assert!(n == RADIX);
    values
}
const INDEXED: [i8; RADIX] = alphabet(0, BANK);
const EXPLICIT: [i8; RADIX] = alphabet(BANK, CODES);

const fn rank(values: &[i8; RADIX], value: i8) -> u8 {
    let mut j = 0;
    while values[j] != value {
        j += 1;
    }
    j as u8
}
static ADDRESS: [[[u8; VECTOR / 2]; 1 << VECTOR]; CODES] = {
    let mut out = [[[0; VECTOR / 2]; 1 << VECTOR]; CODES];
    let mut code = 0;
    while code < CODES {
        let values = if code < BANK { &INDEXED } else { &EXPLICIT };
        let mut mask = 0;
        while mask < 1 << VECTOR {
            let lanes = signed(code, mask);
            let mut j = 0;
            while j < VECTOR / 2 {
                out[code][mask][j] =
                    rank(values, lanes[2 * j]) * RADIX as u8 + rank(values, lanes[2 * j + 1]);
                j += 1;
            }
            mask += 1;
        }
        code += 1;
    }
    out
};
pub const ADDRESS_BYTES: usize = size_of_val(&ADDRESS);
pub const PER_BLOCK: usize = LANES / 2;

type Row = [i16; DOMAIN];
fn row<const E: bool>([a, b]: [i8; 2]) -> Row {
    let values = if E { EXPLICIT } else { INDEXED };
    let left = values.map(|w| i16::from(w) * i16::from(a));
    let right = values.map(|w| i16::from(w) * i16::from(b));
    let mut terms = [0; DOMAIN];
    for (group, base) in terms.chunks_exact_mut(RADIX).zip(left) {
        for (t, v) in group.iter_mut().zip(right) {
            *t = base + v;
        }
    }
    terms
}

// One sparse directory per alphabet. The owner resolves dependencies
// before dispatch. Workers only see immutable pointers, never lookups
// in a mutable map. No byte value is a sentinel.
type Slots = Vec<Option<Box<Row>>>;
const BYTE: usize = 1 << u8::BITS;
#[derive(Default)]
pub struct Bank<const E: bool> {
    pages: Vec<Slots>,
    pub built: usize,
    pub bytes: usize,
}
pub struct Input<'a, const E: bool> {
    d: f32,
    rows: [&'a Row; PER_BLOCK],
}
impl<const E: bool> Bank<E> {
    pub const TERMS: usize = DOMAIN;
    // Conservative allocation bound, including directories and bindings.
    pub fn demand(&self, packs: &[&[Group]]) -> (usize, usize) {
        let mut prior = 0;
        let mut pages = [false; BYTE];
        let mut bytes = if self.pages.is_empty() {
            (BYTE * size_of::<Slots>()).next_power_of_two()
        } else {
            0
        };
        bytes += (packs.len() * size_of::<Vec<Input<E>>>()).next_power_of_two()
            + (packs.len() * size_of::<&[Input<E>]>()).next_power_of_two();
        for pack in packs {
            bytes += (pack.len() * size_of::<Input<E>>()).next_power_of_two();
            for (_, x, _) in *pack {
                for &[a, b] in x.as_chunks::<2>().0 {
                    let (i, j) = (a as u8 as usize, b as u8 as usize);
                    if self.pages.get(i).is_none_or(Vec::is_empty) {
                        if !pages[i] {
                            bytes += BYTE * size_of::<Option<Box<Row>>>();
                            pages[i] = true;
                        }
                    } else if self.pages[i][j].is_some() {
                        prior += 1;
                        continue;
                    }
                    bytes += size_of::<Row>();
                }
            }
        }
        (bytes, prior)
    }
    pub fn bind<'a>(&'a mut self, packs: &[&[Group]]) -> Vec<Vec<Input<'a, E>>> {
        if self.pages.is_empty() {
            self.pages.resize_with(BYTE, Vec::new);
            self.bytes += (BYTE * size_of::<Slots>()).next_power_of_two();
        }
        for pack in packs {
            for (_, x, _) in *pack {
                for &pair @ [a, b] in x.as_chunks::<2>().0 {
                    let page = &mut self.pages[a as u8 as usize];
                    if page.is_empty() {
                        page.resize_with(BYTE, || None);
                        self.bytes += BYTE * size_of::<Option<Box<Row>>>();
                    }
                    page[b as u8 as usize].get_or_insert_with(|| {
                        self.built += 1;
                        self.bytes += size_of::<Row>();
                        Box::new(row::<E>(pair))
                    });
                }
            }
        }
        let pages = &self.pages;
        packs
            .iter()
            .map(|p| {
                p.iter()
                    .map(|(d, x, _)| Input {
                        d: *d,
                        rows: core::array::from_fn(|j| {
                            pages[x[2 * j] as u8 as usize][x[2 * j + 1] as u8 as usize]
                                .as_deref()
                                .unwrap()
                        }),
                    })
                    .collect()
            })
            .collect()
    }
}

type Selection = ([u8; PAIRS], i32);
pub struct Pairs<'a, const E: bool> {
    d: f32,
    selections: [Selection; SUMS],
    lifetime: core::marker::PhantomData<&'a ()>,
}
impl<const E: bool> Pairs<'_, E> {
    #[inline(always)]
    fn select(b: &[u8], g: usize) -> Selection {
        let (indices, signs, factor) = Dictionary::<E>::coordinates(b, g);
        let codes = indices.as_flattened();
        let mut keys = [0; PAIRS];
        for (j, dst) in keys.as_chunks_mut::<VECTOR>().0.iter_mut().enumerate() {
            let mask = if E {
                signs[j]
            } else {
                sign(usize::from(signs[j]))
            };
            let [a, b] = ADDRESS[codes[2 * j]][usize::from(mask & MASK)];
            let [c, d] = ADDRESS[codes[2 * j + 1]][usize::from(mask >> NIB)];
            *dst = [a, b, c, d];
        }
        (keys, factor)
    }
    #[inline(always)]
    fn exact((keys, factor): &Selection, rows: &[&Row; PAIRS]) -> i32 {
        let mut s = 0;
        for (r, &k) in rows.iter().zip(keys) {
            s += i32::from(r[usize::from(k)]);
        }
        s * factor
    }
}
impl<'a, const E: bool> Coefficients for Pairs<'a, E> {
    type Input = Input<'a, E>;
    type Sum = f32;
    const LANES: usize = prism_products::LANES;
    const BYTES: usize = Dictionary::<E>::BYTES;
    const GRID_GROUPS: usize = SUMS;
    #[inline(always)]
    fn prepare(b: &[u8]) -> Self {
        Self {
            d: scale(b),
            selections: core::array::from_fn(|g| Self::select(b, g)),
            lifetime: core::marker::PhantomData,
        }
    }
    #[inline(always)]
    fn apply(&self, sum: &mut f32, x: &Self::Input) {
        let mut total = 0;
        for (sel, rows) in self.selections.iter().zip(x.rows.as_chunks::<PAIRS>().0) {
            total += Self::exact(sel, rows);
        }
        *sum += (self.d * x.d) * total as f32;
    }
    #[inline(always)]
    fn direct(b: &[u8], sum: &mut f32, x: &Self::Input) {
        let mut total = 0;
        for (g, rows) in x.rows.as_chunks::<PAIRS>().0.iter().enumerate() {
            total += Self::exact(&Self::select(b, g), rows);
        }
        *sum += (scale(b) * x.d) * total as f32;
    }
    #[inline(always)]
    fn finish(s: f32) -> f32 {
        Dictionary::<E>::GRID.normalize(s).unwrap()
    }
}
