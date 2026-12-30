# Run at the last source boundary, after the exact contraction is admitted.
(cd "$repo" && node native/equations/lower.mjs "$src" "$base/equations.json" linux)
