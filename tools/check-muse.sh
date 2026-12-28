#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
archive=${1:?directory containing the pinned Muse checkpoint}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash tools/build-decoder.sh "$work/decoder.wasm"
cmp "$work/decoder.wasm" dist/decoder.wasm
g++ -std=c++20 -O2 -ffp-contract=off tools/muse-reference.cpp -lzstd -o "$work/oracle"
node tools/muse-trajectory.mjs "$archive" "$work" "$work/oracle" > "$work/comparison.json"
cmp "$work/comparison.json" prism/muse/comparison.json
echo 'Verified the complete Muse text path and continuation'
