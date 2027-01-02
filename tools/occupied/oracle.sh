#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
dir=$work/oracle
out=$work/results
cp tools/subwords/edges.rs "$dir/"
export PRODUCT_SPAN=$(node -p "require('./prism/subwords/numerical.json').browser.layout.terms")
export PRODUCT_CELLS=$(node -p "require('./prism/subwords/numerical.json').browser.layout.cells")
rustc --edition 2021 -O -Coverflow-checks=yes --target wasm32-unknown-unknown --crate-type cdylib -Ctarget-feature=+simd128 "$dir/edges.rs" -o "$dir/edges.wasm"
node -p "JSON.stringify({edges:new WebAssembly.Instance(new WebAssembly.Module(require('fs').readFileSync('$dir/edges.wasm'))).exports.edges()})" > "$out/edges.json"
n=$(node -p "require('./prism/trunk.json').parameters.d")
sizes=("$((n-1))" "$n" "$((n+1))")
node tools/stream/pair.mjs "$dir" "$work/wasm/activations/src/lib.rs" "${sizes[@]}" > "$out/rows.csv"
node tools/lanes/rejection.mjs "$dir" "${sizes[@]}" > "$out/rejection.json"
node --experimental-wasm-jspi --js-float16array tools/occupied/linked.mjs "$work/control" "$work/candidate" > "$out/linked.json"
