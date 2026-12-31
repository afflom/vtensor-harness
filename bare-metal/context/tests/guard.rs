#[test]
fn complete_classes_and_neighbors() {
    for &value in MEMBERS {
        assert_eq!(resolve_contract(value), CONTINUATION_ID);
        for index in 0..value.len() {
            for bit in 0..u8::BITS {
                let mut next = value;
                next[index] ^= 1 << bit;
                let result = std::panic::catch_unwind(|| resolve_contract(next));
                assert_eq!(result.is_ok(), MEMBERS.contains(&next));
            }
        }
    }
}
