//! Table projection consumes the same verified units as the row engine.
//! The output vector is reserved before pinning. Only a unit crossing
//! two verified spans needs scratch, irrespective of the table size.
use alloc::vec::Vec;
use prism_products::layout::{scale, HALF_BYTES, MASK, NIB};

// GGUF IQ4_NL and Q1_0 each carry one half scale and 128 code bits.
const PAYLOAD: usize = size_of::<u128>();
const BLOCK: usize = HALF_BYTES + PAYLOAD;
const LEVELS: [i8; 1 << NIB] = [
    -127, -104, -83, -65, -49, -35, -22, -10, 1, 13, 25, 38, 53, 69, 89, 113,
];
#[derive(Clone, Copy)]
pub enum Table {
    Float,
    Half,
    Nonlinear,
    Sign,
}
impl Table {
    pub fn bind(fmt: u32, len: usize, values: usize) -> Self {
        let (kind, lanes) = match fmt {
            0 => (Self::Float, 1),
            1 => (Self::Half, 1),
            20 => (Self::Nonlinear, PAYLOAD * u8::BITS as usize / NIB),
            41 => (Self::Sign, PAYLOAD * u8::BITS as usize),
            _ => panic!("unknown table format"),
        };
        assert_eq!(len % kind.unit(), 0);
        assert_eq!((len / kind.unit()).checked_mul(lanes), Some(values));
        kind
    }
    pub fn unit(self) -> usize {
        match self {
            Self::Float => size_of::<f32>(),
            Self::Half => HALF_BYTES,
            Self::Nonlinear | Self::Sign => BLOCK,
        }
    }
    pub fn project(self, bytes: &[u8], values: &mut Vec<f32>) {
        assert_eq!(bytes.len() % self.unit(), 0);
        match self {
            Self::Float => values.extend(
                bytes
                    .as_chunks::<{ size_of::<f32>() }>()
                    .0
                    .iter()
                    .map(|&b| f32::from_le_bytes(b)),
            ),
            Self::Half => values.extend(bytes.as_chunks::<HALF_BYTES>().0.iter().map(|b| scale(b))),
            Self::Nonlinear => {
                for block in bytes.as_chunks::<BLOCK>().0 {
                    let d = scale(block);
                    for shift in [0, NIB] {
                        values.extend(block[HALF_BYTES..].iter().map(|byte| {
                            d * f32::from(LEVELS[usize::from((byte >> shift) & MASK)])
                        }));
                    }
                }
            }
            Self::Sign => {
                for block in bytes.as_chunks::<BLOCK>().0 {
                    let d = scale(block);
                    for byte in &block[HALF_BYTES..] {
                        values.extend((0..u8::BITS).map(|bit| {
                            if byte & (1 << bit) == 0 {
                                -d
                            } else {
                                d
                            }
                        }));
                    }
                }
            }
        }
    }
}
