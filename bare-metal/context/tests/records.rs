// Independently construct the wire bytes, including signed zero, subnormals
// and two-dimensional, ragged histories. Compile the guest's emitted codec.
type V = Vec<f32>;
#[allow(non_camel_case_types)]
#[derive(Debug, Copy, Clone, PartialEq)]
struct f16(u16);
impl f16 {
    fn to_le_bytes(self) -> [u8; 2] {
        self.0.to_le_bytes()
    }
    fn from_le_bytes(v: [u8; 2]) -> Self {
        Self(u16::from_le_bytes(v))
    }
}
struct Record(Vec<u8>);
struct Scan<'a>(&'a [u8]);
impl<'a> Scan<'a> {
    fn take(&mut self, len: usize) -> &'a [u8] {
        let (prefix, tail) = self.0.split_at(len);
        self.0 = tail;
        prefix
    }
}
#[derive(Debug, PartialEq)]
struct Address {
    offset: usize,
    digest: [u8; 32],
}
const CONTEXT: usize = 1024;
mod lex {
    pub fn count() -> usize {
        300
    }
}
include!(env!("PRISM_CHECKPOINT"));

#[test]
fn original_producer_and_authorized_contract() {
    for &contract in MEMBERS {
        let mut r = Record(Vec::new());
        let producer = [85; 32];
        r.authority(&contract, &producer);
        for end in 0..r.0.len() {
            assert!(std::panic::catch_unwind(|| Scan(&r.0[..end]).authority()).is_err());
        }
        let mut s = Scan(&r.0);
        assert_eq!(s.authority(), (CONTINUATION_ID, producer));
        assert!(s.0.is_empty());
        assert_eq!(&r.0[..contract.len()], &contract);
    }
}

#[test]
fn independent_records() {
    let mut r = Record(Vec::new());
    r.authority(&CONTINUATION_ID, &[2; 32]);
    r.sequence(&vec![299, 0], &vec![6]);
    let mut expected = [CONTINUATION_ID.to_vec(), vec![2; 32]].concat();
    expected.extend([2u64, 299, 0, 1, 6].into_iter().flat_map(u64::to_le_bytes));
    assert_eq!(r.0, expected);
    let mut s = Scan(&r.0);
    assert_eq!(s.authority(), (CONTINUATION_ID, [2; 32]));
    assert_eq!(s.sequence(), (vec![299, 0], vec![6]));
    assert!(s.0.is_empty());
    let v = vec![f32::from_bits(1), -0.0, 1.];
    let rows = vec![v.clone(), V::new()];
    let mut r = Record(Vec::new());
    r.layer(&v, &V::new(), &rows, &vec![], &vec![]);
    let mut expected = vec![];
    let vector = |e: &mut Vec<u8>| {
        e.extend(3u64.to_le_bytes());
        e.extend(
            [1u32, 0x80000000, 0x3f800000]
                .into_iter()
                .flat_map(u32::to_le_bytes),
        );
    };
    vector(&mut expected);
    expected.extend(0u64.to_le_bytes());
    expected.extend(2u64.to_le_bytes());
    vector(&mut expected);
    expected.extend([0; 24]);
    assert_eq!(r.0, expected);
    let mut s = Scan(&r.0);
    let (a, b, c, d, e) = s.layer();
    assert!(s.0.is_empty() && b.is_empty() && d.is_empty() && e.is_empty());
    assert_eq!(a[1].to_bits(), 0x80000000);
    assert_eq!(c, rows);
    let mut r = Record(Vec::new());
    let a = Address {
        offset: 512,
        digest: [3; 32],
    };
    r.reference(&123, &a);
    r.lane(&f16(0x8000));
    r.count(&1);
    let mut s = Scan(&r.0);
    assert_eq!(s.reference(), (123, a));
    assert_eq!(s.lane(), (f16(0x8000),));
    assert_eq!(s.count(), (1,));
    assert!(s.0.is_empty());
}
#[test]
fn refuse_nonfinite_invalid_token_and_truncated_sequences() {
    let mut r = Record(Vec::new());
    r.layer(&vec![1.], &vec![], &vec![], &vec![], &vec![]);
    for end in 0..r.0.len() {
        assert!(std::panic::catch_unwind(|| Scan(&r.0[..end]).layer()).is_err());
    }
    r.0[8..12].copy_from_slice(&f32::NAN.to_le_bytes());
    assert!(std::panic::catch_unwind(|| Scan(&r.0).layer()).is_err());
    let ids = [1u64, 300, 0]
        .into_iter()
        .flat_map(u64::to_le_bytes)
        .collect::<Vec<_>>();
    assert!(std::panic::catch_unwind(|| Scan(&ids).sequence()).is_err());
    assert!(std::panic::catch_unwind(|| Scan(&[255; 8]).layer()).is_err());
}
