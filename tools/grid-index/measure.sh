#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?reconstructed control and linked candidate}")
out=$work/results
image=esm/wasm/wllama.wasm
cmp "$work/wasm/incumbent.wasm" "$work/control/$image"
cp -a "$work/control" "$work/candidate"
cp "$work/wasm/$image" "$work/candidate/$image"
jq -n --slurpfile proof "$work/wasm/grid-index.json" --argjson tests "$(node tools/grid-index/check.mjs)" '{proof:$proof[0]} + $tests' >"$out/image.json"
for name in control candidate;do bash tools/grid-index/inspect.sh "$work/$name/$image" >"$work/$name-ops.json";done
jq -s '{control:.[0],candidate:.[1]}' "$work/control-ops.json" "$work/candidate-ops.json" >"$out/instructions.json"
node --experimental-wasm-jspi tools/scaled/rows.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" >"$out/rows.json"
for workload in prefill generation;do
  node tools/grid-index/trial.mjs "$work/candidate" "$work/control/$image" "$workload" >"$work/$workload.jsonl"
  jq -s . "$work/$workload.jsonl" >"$out/$workload.json"
done
