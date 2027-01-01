#!/usr/bin/env bash
# Use the admitted prelinked browser tree. Keep every unchanged object
# read-only. Only the index planner, consumer and factor producer change.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
source=$(realpath "${1:?prepared indexer sources and cmake objects}")
root=$(realpath "${2:?disposable linked control}")
test "$source" != "$root"
cd "$root"
control=$(node -p "require('$repo/prism/placement/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
cp esm/wasm/wllama.wasm control.wasm
cpu=llama.cpp/ggml/src/ggml-cpu
mkdir -p "$cpu"
cp "$source/$cpu/"{ggml-cpu.c,ops.cpp} "$cpu/"
node -p "JSON.stringify(require('$repo/prism/subwords/numerical.json').browser)" > previous.json
node "$repo/native/factors/lower.mjs" activations/src factors.json previous.json
node "$repo/native/factors/bind.mjs" browser "$root" host.json
(
  cd build/llama.cpp/ggml/src
  files=CMakeFiles/ggml-cpu.dir
  flags() { sed -n "s/^$1 = //p" "$files/flags.make"; }
  for unit in ggml-cpu.c ops.cpp; do
    if [[ "$unit" == *.cpp ]]; then compiler=em++; lang=CXX; else compiler=emcc;lang=C;fi
    object="$files/ggml-cpu/$unit.o"
    test -L "$object"
    unlink "$object"
    "$compiler" $(flags "${lang}_DEFINES") $(flags "${lang}_INCLUDES") $(flags "${lang}_FLAGS") \
      -iquote "$source/$cpu" -o "$object" -c "$root/$cpu/$unit"
  done
  test -L libggml-cpu.a
  unlink libggml-cpu.a
  bash "$files/link.txt"
)
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
sha256sum control.wasm esm/wasm/wllama.wasm
