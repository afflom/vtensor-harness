#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?observed browser}")
for task in prefill generation;do
  node tools/column-fibres/observe.mjs "$work/meter" "$work/control/esm/wasm/wllama.wasm" "$task" > "$work/results/$task.json"
done
