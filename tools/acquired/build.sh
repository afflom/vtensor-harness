#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
source=$(realpath "${1:?prepared Wllama tree}")
root=$(realpath "${2:?reconstructed interleave tree}")
test "$root" != "$source"
cd "$root"
image=esm/wasm/wllama.wasm
digest=$(node -p "require('$repo/prism/joins/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$digest" "$image" | sha256sum -c -
cp "$image" incumbent.wasm
cpu=llama.cpp/ggml/src/ggml-cpu
old="$source/$cpu/ggml-cpu.cpp"
new="$root/$cpu/ggml-cpu.cpp"
node "$repo/tools/acquired/lower.mjs" "$old" "$new" > acquired.json
# Map paths to the original build so the module differs only by this unit.
prefix=$(strings incumbent.wasm | sed -n 's|/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.cpp$||p')
test -n "$prefix"
(
  cd build/llama.cpp/ggml/src
  files=CMakeFiles/ggml-cpu.dir
  flags() { sed -n "s/^$1 = //p" "$files/flags.make"; }
  object="$files/ggml-cpu/ggml-cpu.cpp.o"
  test -L "$object"
  unlink "$object"
  em++ "-ffile-prefix-map=$root=$prefix" $(flags CXX_DEFINES) $(flags CXX_INCLUDES) $(flags CXX_FLAGS) \
    -iquote "$source/$cpu" -o "$object" -c "$new"
  test ! -L libggml-cpu.a
  rm libggml-cpu.a
  bash "$files/link.txt"
)
(cd build && bash CMakeFiles/wllama.dir/link.txt)
node scripts/pack_wasm.js build/wllama.wasm "$image"
sha256sum incumbent.wasm "$image"
