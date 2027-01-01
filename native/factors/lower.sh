(
  cd "$repo"
  node native/factors/lower.mjs "$src" "$base/factors.json" "$base/subwords.json"
  node native/factors/bind.mjs linux "$src" "$base/factor-host.json"
)
