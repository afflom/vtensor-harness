#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash tools/prepare-recurrence.sh "$work"
node tools/derive-row-functions.mjs "$work/equations.rs"
printf '\n#[path="equations.rs"]\npub mod equations;\n' >>"$work/ops.rs"
cp tools/row-functions-check.rs "$work/lib.rs"
export PRISM_WIDTH PRISM_GROUPS
PRISM_WIDTH=$(node -p "require('./prism/decoder-operands.json').qwen.config.h")
PRISM_GROUPS=$(node -p "require('./prism/decoder-operands.json').qwen.config.streams")
for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
  rustc --edition=2021 -O --crate-type rlib --target "$target" "$work/lib.rs" -o "$work/$target.rlib"
done
rustc --edition=2021 -O --test "$work/lib.rs" -o "$work/compare"
"$work/compare"
