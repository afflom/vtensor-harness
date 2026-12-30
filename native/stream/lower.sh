# Run at the last source boundary, after the exact contraction is admitted.
(cd "$repo" && node native/stream/lower.mjs "$src" "$base/stream.json" "$base/equations.json")
