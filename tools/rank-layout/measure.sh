#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?linked browser trees}")
out=$work/results
image=esm/wasm/wllama.wasm
bash tools/rank-layout/check.sh "$out/emission.json" >"$out/differential.json"
bash tools/prove-ranks.sh >"$work/domain.log"
awk '/signed coefficients/{print $1}' "$work/domain.log" >"$out/domain.json"
test -s "$out/domain.json"
node --experimental-wasm-jspi tools/rank-layout/rows.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" "$out/emission.json" >"$out/rows.json"
source <(sed -n '/^for task/,$p' tools/column-domain/measure.sh | sed 's@tools/grid-index/trial.mjs@tools/residual/bind.mjs@')
