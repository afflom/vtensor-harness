#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(realpath "${1:?empty private output directory}")
test -d "$out" && test -z "$(ls -A "$out")"
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
patch -s -o "$out/reference.cpp" tools/trace-trunk.cpp < tools/rank-reference.patch
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" "$out/reference.cpp" -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$out/reference"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
import control from './prism/planes-trunk.json' with {type:'json'};
for(const value of [filenames[0],nativeHost(availableParallelism()).workers,
  ...control.steps.map(s=>s.input)])console.log(value);
NODE
)
cd "$out"
ulimit -c 0
./reference "$PRISM_ACTIVATION_LIBRARY" "${args[@]}"
