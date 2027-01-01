#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared upstream browser tree}")
d=$(realpath -m "${2:?new scratch directory}")
mkdir "$d" "$d/results"
bash tools/factors/linux.sh "$d/native" "${3:?Linux GGML build root}" "${4:?RC 20 executable}"
cp "$d/native/"{factor-host,index}.json "$d/results/"
bash tools/factors/check.sh "$d" > "$d/results/contractions.json"
bash tools/factors/control.sh "$upstream" "$d"
bash tools/factors/browser.sh "$upstream" "$d/wasm"
cmp "$d/browser.json" "$d/wasm/factors.json"
cp "$d/wasm/host.json" "$d/results/adapter.json"
cp prism/factors/lineage.json "$d/results/"
bash tools/successors/stage.sh "$upstream" "$d/ui"
for phase in access prefix chain origin idle components placement; do
  node "tools/$phase/site.mjs" "$d/ui"
done
cp "$d/wasm/esm/wasm/wllama.wasm" "$d/ui/esm/wasm/"
node tools/placement/suite.mjs "$d/ui" "$d/results/lifecycle.json"
node tools/factors/trial.mjs "$d/ui" "$d/wasm/control.wasm" | jq -s . > "$d/results/paired.json"
bash tools/equations/site.sh "$d/ui"
bash pages/stage.sh "$d/ui"
node tools/factors/verify.mjs "$d/results" issue
