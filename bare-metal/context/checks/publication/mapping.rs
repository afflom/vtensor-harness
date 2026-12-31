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
        Self { payload, intervals }
    }
    #[inline]
    pub fn resolve(&self, at: usize, through: usize) -> Span {
        assert!(at < through);
        let i = self.intervals.partition_point(|&(_, end, _)| end <= at);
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
