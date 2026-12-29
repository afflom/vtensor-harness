// Carry only a row split across two physical extents. Reuse one allocation
// across projections, reserving space before taking the first page lease.
use alloc::vec::Vec;
pub struct Rows {
    scratch: Vec<u8>,
    stride: usize,
    copied: usize,
}
impl Rows {
    pub fn new(stride: usize, mut scratch: Vec<u8>) -> Self {
        assert!(stride > 0 && scratch.is_empty());
        scratch.reserve(stride);
        Self {
            scratch,
            stride,
            copied: 0,
        }
    }
    pub fn push(&mut self, mut bytes: &[u8], consume: &mut impl FnMut(&[u8])) {
        if !self.scratch.is_empty() {
            let n = bytes.len().min(self.stride - self.scratch.len());
            self.scratch.extend_from_slice(&bytes[..n]);
            if self.scratch.len() < self.stride {
                return;
            }
            consume(&self.scratch);
            self.copied += self.stride;
            self.scratch.clear();
            bytes = &bytes[n..];
        }
        let complete = bytes.len() / self.stride * self.stride;
        if complete != 0 {
            consume(&bytes[..complete]);
        }
        self.scratch.extend_from_slice(&bytes[complete..]);
    }
    pub fn finish(self) -> (usize, Vec<u8>) {
        assert!(self.scratch.is_empty(), "incomplete coefficient row");
        (self.copied, self.scratch)
    }
}
