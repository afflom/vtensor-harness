extern crate alloc;
#[path = "../src/strips.rs"]
mod strips;
use strips::Rows;

#[test]
fn every_boundary_including_rows_larger_than_a_page() {
    for page in 1..=31 {
        for stride in 1..=page * 3 + 1 {
            for offset in 0..page {
                let end = offset + stride * 7;
                let original: Vec<_> = (0..end).map(|i| i as u8).collect();
                let mut read = Rows::new(stride, Vec::new());
                let mut cursor = offset;
                let mut copied = 0;
                let mut chunk = |s: &[u8]| {
                    assert!(!s.is_empty() && s.len() % stride == 0);
                    let expected = &original[cursor..cursor + s.len()];
                    assert_eq!(expected, s);
                    for i in (cursor..cursor + s.len()).step_by(stride) {
                        let crossing = i / page != (i + stride - 1) / page;
                        assert_eq!(crossing, s.as_ptr() != expected.as_ptr());
                        if crossing {
                            copied += stride;
                        }
                    }
                    cursor += s.len();
                };
                for (index, bytes) in original.chunks(page).enumerate() {
                    read.push(
                        if index == 0 { &bytes[offset..] } else { bytes },
                        &mut chunk,
                    );
                }
                assert_eq!(cursor, end);
                assert_eq!(read.finish().0, copied);
            }
        }
    }
}

#[test]
#[should_panic(expected = "incomplete coefficient row")]
fn refuse_truncated_extent() {
    let mut read = Rows::new(3, Vec::new());
    read.push(&[1, 2], &mut |_| panic!("delivered incomplete data"));
    read.finish();
}
