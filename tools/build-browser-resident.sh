#!/usr/bin/env bash
# Use an existing overlay and the same compiled arithmetic worker. Only the
# worker-side placement preference changes. Never alter the reference tree.
set -euo pipefail
cd "$(dirname "$0")/.."
base=$(realpath "${1:?original browser build}")
wasm=$(realpath "${2:?worker WASM}")
out=$(realpath -m "${3:?new browser comparison directory}")
mkdir "$out"
mkdir -p "$out"/{esm/wasm,pages,src}
node tools/browser-control.mjs "$out"
cp pages/bind-worker.mjs "$out/pages/"
cp "$base/esm/index.js" "$out/esm/"
cp "$wasm" "$out/esm/wasm/wllama.wasm"
ln -s "$PWD/prism" "$out/prism"
ln -s "$PWD/node_modules" "$out/node_modules"
ln -s "$base/src/workers-code" "$out/src/workers-code"
ln -s "$base/examples" "$out/examples"
ln -s "$base/check-gguf.mjs" "$out/check-gguf.mjs"
patch --batch --fuzz=0 -d "$out" -p1 < tools/browser-resident.patch
(cd "$out" && node pages/bind-worker.mjs)
