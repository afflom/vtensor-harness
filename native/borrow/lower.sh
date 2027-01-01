(
  cd "$repo"
  node native/borrow/lower.mjs "$src" "$base/borrow.json" "$base/continuous.json"
  node native/borrow/check.mjs "$base" "$src" "$root/verdant/crates/verdant-tensor/src/linear/grouped.rs"
  rustc --edition 2021 -O "$base/borrow-check.rs" -o "$base/borrow-check"
  "$base/borrow-check" | tee "$base/borrow.log"
)
