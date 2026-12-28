#!/usr/bin/env bash
# One reference per distinct input, one independent client per occurrence.
set -euo pipefail
umask 077
ulimit -c 0
build=$(realpath "${1:?prepared wllama tree}")
work=$(realpath "${2:?empty private output directory}")
shift 2
test -d "$work" && test -z "$(ls -A "$work")" && test "$#" -gt 0 || {
  echo 'Expected an empty output directory and one or more prompt files' >&2
  exit 1
}
inputs=()
for path in "$@"; do inputs+=("$(realpath "$path")"); done
cd "$(dirname "$0")/.."
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/prompt-reference.cpp -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$work/reference"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
for(const value of [filenames[0],nativeHost(availableParallelism()).workers])console.log(value);
NODE
)
dirs=()
for path in "${inputs[@]}"; do
  test -s "$path"
  id=$(sha256sum < "$path")
  dir="$work/${id%% *}"
  if ! test -d "$dir"; then
    mkdir "$dir"
    cp "$path" "$dir/question.txt"
    (cd "$dir"; "$work/reference" "$PRISM_ACTIVATION_LIBRARY" "${args[@]}" <question.txt >reference.out 2>reference.log)
  fi
  cmp "$path" "$dir/question.txt"
  dirs+=("$dir")
done
node tools/inference-trial.mjs "$build" "${dirs[@]}" >"$work/inference.json"
