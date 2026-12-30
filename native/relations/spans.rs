//! Lower an ordered coordinate relation to contiguous source spans.
//! Shape, strides and the index operand belong to a particular demand.
//! A plan retains no tensor pointer, expanded row or per-coordinate program.
#[derive(Clone, Copy, Debug)]
pub struct Layout<const N: usize> {
    pub shape: [usize; N],
    pub stride: [usize; N],
}

impl<const N: usize> Layout<N> {
    // Prove every coordinate is in bounds, including padded and permuted views.
    pub fn prove(&self, word: usize, available: usize) -> Option<usize> {
        let mut extent = word;
        let mut volume = 1usize;
        for (n, step) in self.shape.into_iter().zip(self.stride) {
            extent = extent.checked_add(n.checked_sub(1)?.checked_mul(step)?)?;
            volume = volume.checked_mul(n)?;
        }
        (word > 0 && extent <= available).then_some(volume)
    }

    // Called only for a proven layout and an in-domain linear coordinate.
    fn offset(&self, mut at: usize, start: usize) -> usize {
        let mut base = 0;
        for axis in start..N {
            base += (at % self.shape[axis]) * self.stride[axis];
            at /= self.shape[axis];
        }
        base
    }
}

pub struct Selection<'a, const N: usize> {
    pub layout: Layout<N>,
    pub indices: &'a [u8],
}

impl<const N: usize> Selection<'_, N> {
    fn index(&self, position: usize) -> Option<usize> {
        let offset = self.layout.offset(position, 0);
        let bytes = self.indices.get(offset..)?.first_chunk()?;
        i32::from_ne_bytes(*bytes).try_into().ok()
    }
}

pub struct Plan<'a, const N: usize> {
    source: Layout<N>,
    selection: Option<Selection<'a, N>>,
    contiguous: usize,
    width: usize,
    word: usize,
    count: usize,
}

impl<'a, const N: usize> Plan<'a, N> {
    pub fn resolve(
        source: Layout<N>,
        available: usize,
        word: usize,
        selection: Option<Selection<'a, N>>,
        output_elements: usize,
    ) -> Option<Self> {
        let elements = source.prove(word, available)?;
        let (count, axes) = if let Some(ids) = &selection {
            // A selection replaces axis 1. The remaining axes identify
            // independent planes, never interchangeable index domains.
            if N < 2
                || ids.layout.shape[N - 1] != 1
                || source.shape[2..] != ids.layout.shape[1..N - 1]
                || source.stride[0] != word
            {
                return None;
            }
            let n = ids.layout.prove(size_of::<i32>(), ids.indices.len())?;
            if n.checked_mul(source.shape[0])? != output_elements {
                return None;
            }
            // Preflight the complete domain before publishing any result.
            for i in 0..n {
                if ids.index(i)? >= source.shape[1] {
                    return None;
                }
            }
            (n, 1)
        } else {
            if elements != output_elements {
                return None;
            }
            (elements, N)
        };
        let mut width = 1usize;
        let mut contiguous = 0;
        for axis in 0..axes {
            if source.shape[axis] != 1 && source.stride[axis] != width.checked_mul(word)? {
                break;
            }
            width = width.checked_mul(source.shape[axis])?;
            contiguous += 1;
        }
        let count = if selection.is_some() {
            count
        } else {
            count / width
        };
        Some(Self {
            source,
            selection,
            contiguous,
            width,
            word,
            count,
        })
    }

    pub fn width(&self) -> usize {
        self.width
    }

    // The index view stays immutably borrowed from preflight to the last read.
    pub fn spans(&self) -> impl Iterator<Item = std::ops::Range<usize>> + '_ {
        (0..self.count).map(move |i| {
            let start = match &self.selection {
                None => self.source.offset(i, self.contiguous),
                Some(ids) => {
                    let plane = i / ids.layout.shape[0];
                    self.source.offset(plane, 2)
                        + ids.index(i).expect("preflighted index") * self.source.stride[1]
                }
            };
            start..start + self.width * self.word
        })
    }
}
