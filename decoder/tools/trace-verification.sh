#!/usr/bin/env bash
set -euo pipefail
umask 077
ulimit -c 0
result=$(realpath "${1:?empty private output directory}")
prompt=$(realpath "${2:?completion prompt}")
test -d "$result" && test -z "$(ls -A "$result")" && test -s "$prompt"
cd "$(dirname "$0")/.."
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/verification-reference.cpp -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$result/reference"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
for(const value of [filenames[0],nativeHost(availableParallelism()).workers])console.log(value);
NODE
)
cd "$result"
cp "$prompt" prompt.txt
./reference "$PRISM_ACTIVATION_LIBRARY" "${args[@]}" < prompt.txt
