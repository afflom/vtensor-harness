#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?compiled candidate tree}")
out=$work/results
image=esm/wasm/wllama.wasm
source <(sed -n '/^node .*rows.mjs/p' tools/column-domain/measure.sh)
source <(sed -n '/^node .*scales.mjs/p;/^bash .*inspect.sh/p' tools/linear-use/measure.sh)
node --experimental-wasm-jspi --js-float16array tools/residual/scales.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" > "$out/shared.json"
node tools/scaled/check.mjs >"$out/layout.json"
bash tools/linear-use/inspect.sh "$work"
source <(sed -n '/^for task/,$p' tools/column-domain/measure.sh | sed 's@tools/grid-index/trial.mjs@tools/residual/bind.mjs@')
