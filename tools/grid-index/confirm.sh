#!/usr/bin/env bash
# Seal the first run before reversing the workload order. All observations
# participate in the combined decision, including any adverse ones.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?measured scratch tree}")
out=$work/results
node tools/grid-index/confirm.mjs "$out"
mkdir "$out/confirmation"
for task in generation prefill;do
  node tools/grid-index/trial.mjs "$work/candidate" "$work/control/esm/wasm/wllama.wasm" "$task" >"$work/second-$task.jsonl"
  jq -s . "$work/second-$task.jsonl" >"$out/confirmation/$task.json"
done
