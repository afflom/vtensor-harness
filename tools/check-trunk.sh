#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?prepared wllama directory}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
bash tools/build-decoder.sh "$work/decoder.wasm"
cmp "$work/decoder.wasm" dist/decoder.wasm
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" tools/decoder-reference.cpp \
  -L"$lib" -Wl,-rpath,"$lib" -lggml-base -o "$work/oracle"
node tools/trunk-trial.mjs "$build" "$work" "$work/oracle" > "$work/report.json"
cmp "$work/report.json" prism/trunk-comparison.json
echo 'Verified the complete Qwen text path and continuation'
