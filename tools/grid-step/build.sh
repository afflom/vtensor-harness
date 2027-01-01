#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?reproduced browser tree}")
root=$work/wasm
image=esm/wasm/wllama.wasm
cmp "$work/control/$image" "$root/$image"
node tools/grid-step/lower.mjs "$root" "$work/results" > "$work/results/grid-step.json"
(
  cd "$root"
  cmp projection.json "$repo/prism/linear-use/projection.json"
  cpu=llama.cpp/ggml/src/ggml-cpu
  file=$root/$cpu/ggml-cpu.c
  test -f "$file" && test ! -L "$file"
  test ! -e qualified.c
  mv "$file" qualified.c
  (cd "$repo" && node tools/grid-step/intake.mjs "$root/qualified.c" "$file") >"$work/results/intake.json"
  prefix=$(strings "$image" | sed -n 's|/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.cpp$||p')
  test -n "$prefix"
  recipe=$repo/tools/pareto/build.sh
  # Reuse the existing compile flags and link recipe for the single observed unit.
  (
    cd build/llama.cpp/ggml/src
    source <(sed -n '/^  files=/,/^  flags()/p; /^  object=.*ggml-cpu.c.o"/,/^  bash .*link.txt/p' "$recipe")
  )
  export CARGO_NET_OFFLINE=true
  source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh" | sed 's/cargo build /cargo rustc /; /cargo rustc /s/$/ -- -Ctarget-feature=+relaxed-simd/')
  link_module
)
cp -a "$work/control" "$work/candidate"
cp "$root/$image" "$work/candidate/$image"
cp "$root/projection.json" "$work/results/projection.json"
sha256sum "$work/control/$image" "$work/candidate/$image"
