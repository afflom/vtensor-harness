#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama build}")
work=$(realpath "${2:?empty scratch directory}")
mkdir "$work/results"
out=$work/results
git cat-file blob "$(node -p "require('./prism/interleave/image.json').original")" > "$work/original.wasm"
bash tools/interleave/control.sh "$upstream" "$work"
bash tools/interleave/build.sh "$work/wasm"
bash tools/scaled/build.sh "$work/wasm"
cases=$(node tools/scaled/check.mjs)
jq -n --slurpfile p "$work/wasm/scaled.json" --argjson cases "$cases" '{proof:$p[0]} + $cases' > "$out/image.json"
stage=tools/successors/stage.sh
bash -c "$(sed "s@import {verifyModule} from './tools/worker-identity.mjs';@import {worker as verifyModule} from './tools/demand/outcomes.mjs';@" "$stage")" "$stage" "$upstream" "$work/ui"
for phase in access prefix chain origin idle components placement boundaries segments;do
  node "tools/$phase/site.mjs" "$work/ui"
done
node tools/segments/telemetry.mjs "$work/ui"
node tools/pins/site.mjs "$work/ui"
node tools/pins/telemetry.mjs "$work/ui"
for phase in extent-team loader ready joins;do node "tools/$phase/site.mjs" "$work/ui";done
cp "$work/wasm/esm/wasm/wllama.wasm" "$work/ui/esm/wasm/wllama.wasm"
for workload in prefill generation;do
  node tools/scaled/trial.mjs "$work/ui" "$work/wasm/incumbent.wasm" "$workload" | jq -s . > "$out/$workload.json"
done
node --experimental-wasm-jspi tools/scaled/rows.mjs "$work/ui" "$work/wasm/incumbent.wasm" "$work/wasm/esm/wasm/wllama.wasm" > "$out/rows.json"
node tools/scaled/verify.mjs "$out" issue
