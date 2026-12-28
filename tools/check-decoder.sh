#!/usr/bin/env bash
# The reference program links the same pinned GGML source used by the
# checkpoint importer. It uses independent GGML coefficient decoding.
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?prepared wllama directory}
archive=${2:?directory containing the Muse shard}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
bash tools/build-decoder.sh "$work/decoder.wasm"
cmp "$work/decoder.wasm" dist/decoder.wasm
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" tools/decoder-reference.cpp \
  -L"$lib" -Wl,-rpath,"$lib" -lggml-base -o "$work/reference"
layer=$(node -p 'require("./prism/decoder-operands.json").layer')
node tools/decoder-operands.mjs "$build" "$work/weights" "$archive" "$layer"
node tools/decoder-trial.mjs "$work/weights" "$work/decoder.wasm" "$work/reference" > "$work/report.json"
cmp "$work/report.json" prism/decoder-comparison.json
echo 'Verified decoder intermediates and continuation'
