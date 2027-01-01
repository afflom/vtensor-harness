#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?scratch}")
out="$work/results"
image=esm/wasm/wllama.wasm
recipe=tools/column-domain/measure.sh
bash -c "$(sed '/^for task/,$d' "$recipe")" "$recipe" "$work"
node --experimental-wasm-jspi --js-float16array tools/linear-use/scales.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" >"$out/scales.json"
bash tools/strip/inspect.sh "$work/control/$image" "$work/candidate/$image" >"$out/instructions.json"
source <(sed -n '/^for task/,$p' "$recipe")
