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
file="$root/$cpu/ggml-cpu.c"
test ! -L "$file"
test ! -e "$root/pareto.c"
mv "$file" "$root/pareto.c"
node "$repo/tools/pareto/lower.mjs" "$old" "$root/pareto.c" "$new" "$file" > pareto.json
# Map paths to the original build so the module differs only by the bound units.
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
