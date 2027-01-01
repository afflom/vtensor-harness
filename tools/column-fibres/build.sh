#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
source=$(realpath "${1:?prepared source}")
work=$(realpath "${2:?reproduced browser}")
root=$work/wasm
image=esm/wasm/wllama.wasm
cd "$root"
cmp "$image" "$work/control/$image"
cmp projection.json "$repo/prism/linear-use/projection.json"
cpu=llama.cpp/ggml/src/ggml-cpu
file=$root/$cpu/ggml-cpu.c
test -f "$file" && test ! -L "$file"
test ! -e qualified.c
mv "$file" qualified.c
node "$repo/tools/column-fibres/lower.mjs" qualified.c "$file" >"$work/results/binding.json"
prefix=$(strings "$image" | sed -n 's|/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.cpp$||p')
test -n "$prefix"
recipe=$repo/tools/pareto/build.sh
# Reuse the existing compile flags and link recipe for the single observed unit.
(
  cd build/llama.cpp/ggml/src
  source <(sed -n '/^  files=/,/^  flags()/p; /^  object=.*ggml-cpu.c.o"/,/^  bash .*link.txt/p' "$recipe")
)
source <(sed -n '/^(cd build &&/p; /^node scripts\/pack_wasm/p' "$recipe")
cp -a "$work/control" "$work/meter"
cp "$image" "$work/meter/$image"
sha256sum "$work/control/$image" "$work/meter/$image"
