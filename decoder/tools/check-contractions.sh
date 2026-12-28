#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
for realization in direct factored oriented grouped;do
  bash tools/prepare-contractions.sh "$work" "$realization"
  cp tools/contraction-check.rs "$work/lib.rs"
  for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
    flags=()
    if [[ "$target" == wasm32-* ]]; then flags=(-Ctarget-feature=+simd128);fi
    rustc --edition=2021 -O --crate-type rlib --target "$target" "${flags[@]}" "$work/lib.rs" -o "$work/$target.rlib"
  done
  rustc --edition=2021 -O --test "$work/lib.rs" -o "$work/compare"
  "$work/compare"
done
