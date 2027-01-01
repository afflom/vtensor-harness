#!/usr/bin/env bash
# Relink the C++ observer only after retaining the uninstrumented image.
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?measured scratch tree}")
image=esm/wasm/wllama.wasm
cmp "$work/wasm/$image" "$work/candidate/$image"
cmp "$work/wasm/incumbent.wasm" "$work/control/$image"
export measured=$(jq -er '.providers[1].module' "$work/results/rows.json")
test -n "$measured"
script=tools/prices/build.sh
bash -c "$(sed -e 's@^digest=.*@digest=$measured@' \
  -e 's/incumbent.wasm/linked.wasm/g;s@tools/prices/lower.mjs@tools/grid-index/meter.mjs@;s/> prices.json/> exposure.json/' "$script")" "$script" "$upstream" "$work/wasm"
cp -a "$work/control" "$work/meter"
cp "$work/wasm/$image" "$work/meter/$image"
cp "$work/wasm/exposure.json" "$work/results/meter.json"
node tools/grid-index/probe.mjs "$work/meter" "$work/control/$image" >"$work/results/exposure.json"
