#[path = "../src/mapping.rs"]
mod mapping;
use mapping::{Mapping, Span};

const ROM: &[u8] = b"sealabcdefghmnop";
type RomRank = u8;
use RANGES as ROM_INTERVALS;
const RANGES: &[(usize, usize, usize)] = &[(4, 12, 0), (16, 20, 8)];

#[test]
fn every_partial_operand_and_read_ahead_stops_at_ownership_change() {
    let map = Mapping::bind(ROM, b"seal", 4, RANGES, 24);
    for first in 0..24 {
        for end in first + 1..=24 {
            let mut at = first;
            while at < end {
                match map.resolve(at, end) {
                    Span::Mapped(data) => {
                        let (base, stop) = if at < 12 { (4, 12) } else { (16, 20) };
                        assert!(at >= base && at < stop);
                        assert_eq!(data.len(), end.min(stop) - at);
                        assert_eq!(data, &b"abcdefghijklmnop"[at - 4..at - 4 + data.len()]);
                        assert_eq!(
                            data.as_ptr(),
                            ROM[if at < 12 { at } else { at - 4 }..].as_ptr()
                        );
                        at += data.len();
                    }
                    Span::Raw(stop) => {
                        assert_eq!(
                            stop,
                            end.min(match at {
                                0..4 => 4,
                                12..16 => 16,
                                20..24 => 24,
                                _ => panic!(),
                            })
                        );
                        at = stop;
                    }
                }
            }
            assert_eq!(at, end);
        }
    }
}

#[test]
fn rejects_aliases_holes_wrong_identity_and_wrong_lengths() {
    for ranges in [
        &[(4, 12, 0), (8, 12, 8)][..],
        &[(4, 12, 0), (16, 20, 7)],
        &[(4, 12, 0), (16, 20, 9)],
        &[(4, 12, 0), (16, 19, 8)],
        &[(4, 12, 0), (24, 28, 8)],
        &[(4, 12, 0)][..],
    ] {
        assert!(std::panic::catch_unwind(|| Mapping::bind(ROM, b"seal", 4, ranges, 24)).is_err());
    }
    assert!(std::panic::catch_unwind(|| Mapping::bind(ROM, b"fake", 4, RANGES, 24)).is_err());
}

#[test]
fn immutable_native_views_preserve_bits_and_cannot_cross_the_grant() {
    #[repr(align(4))]
    struct Bytes([u8; 16]);
    static DATA: Bytes = Bytes([0, 0, 0, 0, 0, 0, 0, 128, 1, 0, 192, 127, 255, 255, 255, 255]);
    let map = Mapping::bind(&DATA.0, &[0; 4], 4, RANGES, 24);
    let view = map.floats(4, 8);
    assert_eq!(view.as_ptr().cast::<u8>(), DATA.0[4..].as_ptr());
    assert_eq!(view[0].to_bits(), (-0.0f32).to_bits());
    assert_eq!(view[1].to_bits(), 0x7fc00001);
    assert_eq!(map.floats(16, 4)[0].to_bits(), u32::MAX);
    for (off, len) in [(4, 12), (5, 4), (4, 3), (12, 4), (16, 8), (usize::MAX, 1)] {
        assert!(std::panic::catch_unwind(|| map.floats(off, len)).is_err());
    }
}

#[test]
fn rejects_well_formed_but_different_placement() {
    // Same physical byte count and aligned, ordered runs. Only the
    // compiled assignment of capabilities distinguishes these layouts.
    let moved = &[(0, 8, 0), (12, 16, 8)];
    assert!(std::panic::catch_unwind(|| Mapping::bind(ROM, b"seal", 4, moved, 24)).is_err());
}
