#!/usr/bin/env bash
# Recreate both the selected worker and the original row module in scratch.
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama source tree}")
scratch=$(realpath "${2:?empty scratch directory}")
test -z "$(ls -A "$scratch")"
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$upstream" "$scratch"
git cat-file blob "$(node -p "require('./prism/interleave/image.json').original")" >"$scratch/original.wasm"
bash tools/interleave/control.sh "$upstream" "$scratch"
bash tools/interleave/build.sh "$scratch/wasm"
image=esm/wasm/wllama.wasm
cmp "$scratch/control/$image" "$scratch/wasm/$image"
bash tools/quotient/build.sh "$upstream" "$scratch/wasm"
cp -a "$scratch/control" "$scratch/numerical"
cp "$scratch/wasm/$image" "$scratch/numerical/$image"
cp "$scratch/wasm/quotient.json" "$scratch/results/binding.json"
node tools/quotient/probe.mjs "$scratch/numerical" "$scratch/control/$image" >"$scratch/results/prefill.json"
node tools/quotient/verify.mjs "$scratch/results" compare
