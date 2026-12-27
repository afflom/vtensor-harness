patch --batch --fuzz=0 -d "$src" -p1 < tools/exposure.patch
cp native/recall.rs prism/products/exposure.rs "$src/"
cat >>"$src/products/eligibility.rs" <<'ELIGIBILITY'

impl History {
    pub fn distance(&self, now: u64) -> Option<u64> {
        now.checked_sub(self.last?).filter(|&d| d != 0)
    }
}
ELIGIBILITY
rustc --edition 2021 --test "$src/exposure.rs" -o "$base/check-exposure"
"$base/check-exposure"
