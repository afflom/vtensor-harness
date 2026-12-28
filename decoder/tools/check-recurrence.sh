#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash tools/prepare-recurrence.sh "$work"
cp tools/recurrence-check.rs "$work/lib.rs"
export PRISM_TEST_WIDTH
PRISM_TEST_WIDTH=$(node -p "require('./prism/trunk.json').parameters.d")
for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
  rustc --edition=2021 -O --crate-type rlib --target "$target" "$work/lib.rs" -o "$work/$target.rlib"
done
rustc --edition=2021 -O --test "$work/lib.rs" -o "$work/compare"
"$work/compare"
