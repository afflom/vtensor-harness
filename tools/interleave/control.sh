#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared upstream wllama tree}")
work=$(realpath "${2:?scratch directory}")
export CARGO_NET_OFFLINE=true
dir="$work/rows"
mkdir "$dir" "$dir/source" "$dir/control"
cp prism/products/{ops,exponential}.rs "$dir/"
cp prism/products/exponential.rs "$dir/source"
source <(sed -n '/^sed -n .*activations/,/^node native\/lanes\/lower.mjs/p' tools/lanes/check.sh)
node native/subwords/lower.mjs "$dir/source" "$dir/subwords-browser.json" "$dir/lanes-browser.json"
mv "$dir/source" "$dir/browser"
bash tools/factors/control.sh "$upstream" "$work"
# Clang includes __FILE__ paths in both GGML objects. Derive their prefix
# from the authenticated original image so a fresh scratch path is immaterial.
original=$(strings "$work/original.wasm" | sed -n 's|/llama.cpp/ggml/src/ggml-cpu/ops.cpp$||p')
test -n "$original"
export original
recipe=tools/factors/browser.sh
grep -Fq '"$compiler" $(flags' "$recipe"
bash -c "$(sed 's/"$compiler" /"$compiler" "-ffile-prefix-map=$root=$original" /' "$recipe")" "$recipe" "$upstream" "$work/wasm"
cmp "$work/original.wasm" "$work/wasm/esm/wasm/wllama.wasm"
