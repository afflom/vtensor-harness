#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(realpath -m "${1:?new qualification directory}")
ggml=$(realpath "${2:?admitted Linux GGML build root}")
parent=$(realpath "${3:?RC 20 executable}")
mkdir "$dir"
node tools/factors/parent.mjs "$parent" "$dir/previous.so"
node tools/borrow/materialize.mjs "$dir/app"
(
  cd "$dir/app"
  node tools/factors/prepare.mjs
  NODE_OPTIONS="--import=$PWD/tools/stream/inputs.mjs" bash native/assemble.sh
)
build="$dir/app/.local/build"
cp "$build/factor-host.json" "$dir/"
node tools/resolution/compare.mjs "$ggml" "$dir/previous.so" \
  "$build/provider/release/libvtensor_backend.so" \
  "$(node -p "require('./prism/resolution/index.json').cases[0].columns")" > "$dir/index.json"
