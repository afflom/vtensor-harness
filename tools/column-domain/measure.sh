#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?scratch}")
out=$work/results
image=esm/wasm/wllama.wasm
cmp "$work/control/$image" "$work/wasm/incumbent.wasm"
test ! -e "$work/candidate"
cp -a "$work/control" "$work/candidate"
cp "$work/wasm/$image" "$work/candidate/$image"
cp "$work/wasm/projection.json" "$out/projection.json"
node --experimental-wasm-jspi tools/column-domain/rows.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" "$out/emission.json" >"$out/rows.json"
for task in prefill generation;do
  node tools/grid-index/trial.mjs "$work/candidate" "$work/control/$image" "$task" >"$work/$task.jsonl"
  jq -s . "$work/$task.jsonl" >"$out/$task.json"
done
