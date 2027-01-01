#!/usr/bin/env bash
# Only the CPU dispatcher is recompiled in the private interleave tree.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
source=$(realpath "${1:?prepared Wllama tree}")
root=$(realpath "${2:?isolated interleave tree}")
test "$source" != "$root"
cd "$root"
image=esm/wasm/wllama.wasm
digest=$(node -p "require('$repo/prism/joins/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$digest" "$image" | sha256sum -c -
cp "$image" incumbent.wasm
cpu=llama.cpp/ggml/src/ggml-cpu
file="$root/$cpu/ggml-cpu.c"
test ! -L "$file"
test ! -e "$root/original.c"
mv "$file" "$root/original.c"
node "$repo/tools/dispatch/lower.mjs" "$root/original.c" "$file" >dispatch.json
prefix=$(strings incumbent.wasm | sed -n 's|/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.c$||p')
test -n "$prefix"
(
  cd build/llama.cpp/ggml/src
  files=CMakeFiles/ggml-cpu.dir
  flags() { sed -n "s/^$1 = //p" "$files/flags.make"; }
  object="$files/ggml-cpu/ggml-cpu.c.o"
  test ! -L "$object"
  emcc "-ffile-prefix-map=$root=$prefix" $(flags C_DEFINES) $(flags C_INCLUDES) $(flags C_FLAGS) \
    -iquote "$source/$cpu" -o "$object" -c "$file"
  test ! -L libggml-cpu.a
  rm libggml-cpu.a
  bash "$files/link.txt"
)
(cd build && bash CMakeFiles/wllama.dir/link.txt)
node scripts/pack_wasm.js build/wllama.wasm "$image"
sha256sum incumbent.wasm "$image"
