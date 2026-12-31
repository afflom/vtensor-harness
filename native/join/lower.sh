(
  cd "$repo"
  rustc --edition=2021 native/join/groups.rs -o "$base/groups"
  node native/join/lower.mjs linux "$src" "$("$base/groups")" "$base/lanes.json" "$base/join.json"
  cp "$src/packed.rs" "$base/packed.rs"
  rustc --edition=2021 -O "$base/check-packed.rs" -o "$base/check-join"
  "$base/check-join" | tee "$base/joins.log"
)
