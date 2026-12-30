# Called inside the build-private Verdant checkout after all upstream edits.
target="$root/verdant/crates/verdant-tensor/src/linear"
cp "$target/ranking.rs" "$root/ranking-original.rs"
(cd "$repo" && node native/ordering/lower.mjs "$target" "$base/ordering.json")
patch --batch --fuzz=0 -d "$target" -p1 < "$repo/native/ordering/ranking.diff"
cp "$target/"{prefix,ranking}.rs "$root/"
cp "$repo/native/ordering/check.rs" "$root/"
