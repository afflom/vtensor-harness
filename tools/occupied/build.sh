#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
repo=$PWD
work=$(realpath "${1:?reproduced browser}")
out="$work/results"
image=esm/wasm/wllama.wasm
cmp "$work/control/$image" "$work/wasm/$image"
cmp prism/linear-use/projection.json "$work/wasm/projection.json"
cp -a "$work/control" "$work/candidate"
mkdir "$work/oracle" "$work/oracle/control" "$work/oracle/source"
src=$work/wasm/activations/src
cp "$src"/{radix,ops,exponential}.rs "$work/oracle/control/"
node tools/occupied/lower.mjs "$work/wasm" > "$out/program.json"
cp "$src"/{radix,ops,exponential}.rs "$work/oracle/source/"
(
  cd "$work/wasm"
  export CARGO_NET_OFFLINE=true
  source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
  link_module
)
cp "$work/wasm/$image" "$work/candidate/$image"
