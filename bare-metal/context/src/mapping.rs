//! Immutable logical byte ranges backed by a sealed projection ROM.
pub struct Mapping {
    payload: &'static [u8],
    intervals: &'static [(usize, usize, usize)],
}
pub enum Span {
    Mapped(&'static [u8]),
    Raw(usize),
}
impl Mapping {
    pub fn bind(
        rom: &'static [u8],
        identity: &[u8],
        page: usize,
        intervals: &'static [(usize, usize, usize)],
        logical: usize,
    ) -> Self {
        let (header, payload) = rom.split_at(page);
        assert!(header.starts_with(identity), "wrong sealed directory");
        let mut cursor = 0;
        let mut previous = None;
        for &(first, end, offset) in intervals {
            assert!(first < end && end <= logical && first % page == 0 && end % page == 0);
            assert!(previous.is_none_or(|last| last < first));
            assert_eq!(offset, cursor);
            cursor = cursor.checked_add(end - first).unwrap();
            previous = Some(end);
        }
        assert_eq!(cursor, payload.len());
        assert_eq!(intervals, crate::ROM_INTERVALS);
        Self { payload, intervals }
    }
    #[inline]
    pub fn resolve(&self, at: usize, through: usize) -> Span {
        assert!(at < through);
        let i = ordinal(at);
        match self.intervals.get(i) {
            Some(&(first, end, offset)) if first <= at => {
                let start = offset + (at - first);
                Span::Mapped(&self.payload[start..start + (end.min(through) - at)])
            }
            Some(&(first, _, _)) => Span::Raw(through.min(first)),
            None => Span::Raw(through),
        }
    }
}

impl Mapping {
    pub fn floats(&self, at: usize, bytes: usize) -> &'static [f32] {
        let end = at.checked_add(bytes).unwrap();
        let Span::Mapped(data) = self.resolve(at, end) else {
            panic!("immutable view outside mapped domain");
        };
        assert_eq!(data.len(), bytes, "incomplete immutable view");
        assert!(cfg!(target_endian = "little"));
        // SAFETY: ROM is immutable for the whole provider lifetime and
        // every bit pattern is a valid f32. Refuse partial or unaligned views.
        let (left, values, right) = unsafe { data.align_to::<f32>() };
        assert!(left.is_empty() && right.is_empty(), "misaligned immutable view");
        values
    }
}
// Compile the admitted extent order into a directory. A single comparison
// resolves a bucket exactly iff it contains at most one interior stop.
// Stops at the bucket origin already belong to its successor.
type Extent = (usize, usize, usize);

const fn shift_for(runs: &[Extent]) -> u32 {
    let mut shift = usize::BITS - 1;
    loop {
        let mut i = 1;
        while i < runs.len() {
            let left = runs[i - 1].1;
            let right = runs[i].1;
            assert!(left < right);
            if left >> shift == right >> shift && left != (left >> shift) << shift {
                break;
            }
            i += 1;
        }
        if i >= runs.len() {
            return shift;
        }
        shift -= 1;
    }
}

const fn slots(runs: &[Extent], shift: u32) -> usize {
    if runs.is_empty() {
        0
    } else {
        ((runs[runs.len() - 1].1 - 1) >> shift) + 1
    }
}

const fn lower<const N: usize>(runs: &[Extent], shift: u32) -> [crate::RomRank; N] {
    assert!(N == slots(runs, shift));
    let mut directory = [0; N];
    let mut i = 0;
    let mut slot = 0;
    while slot < N {
        let origin = slot << shift;
        while runs[i].1 <= origin {
            i += 1;
        }
        // Prove rank at the origin and exclude a second interior stop.
        assert!(i == 0 || runs[i - 1].1 <= origin);
        assert!(origin < runs[i].1);
        assert!(i + 1 == runs.len() || runs[i + 1].1 >> shift > slot);
        directory[slot] = i as crate::RomRank;
        assert!(directory[slot] as usize == i);
        slot += 1;
    }
    directory
}

const SHIFT: u32 = shift_for(crate::ROM_INTERVALS);
static DIRECTORY: [crate::RomRank; slots(crate::ROM_INTERVALS, SHIFT)] =
    lower(crate::ROM_INTERVALS, SHIFT);

#[inline]
fn ordinal(at: usize) -> usize {
    let Some(&index) = DIRECTORY.get(at >> SHIFT) else {
        return crate::ROM_INTERVALS.len();
    };
    let i = index as usize;
    i + usize::from(crate::ROM_INTERVALS[i].1 <= at)
}
