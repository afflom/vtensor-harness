#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
original=$(realpath "${1:?verified browser tree with factor WASM}")
work=$(realpath -m "${2:?new scratch directory}")
mkdir "$work" "$work/results"
for build in control candidate;do
  bash tools/successors/stage.sh "$original" "$work/$build"
  for phase in access prefix chain origin idle components placement boundaries;do
    node "tools/$phase/site.mjs" "$work/$build"
  done
done
node tools/segments/catalog.mjs "$work/control" "$work/results/catalog.json"
cmp "$work/results/catalog.json" prism/segments/catalog.json
node tools/segments/site.mjs "$work/candidate"
node tools/segments/telemetry.mjs "$work/candidate"
node tools/segments/suite.mjs "$work/candidate" "$work/results/lifecycle.json"
node tools/segments/trial.mjs "$work/control" "$work/candidate" | jq -s . > "$work/results/pairs.json"
node tools/segments/refusal.mjs "$work/candidate" "$work/results/refusal.json"
bash tools/equations/site.sh "$work/candidate"
bash pages/stage.sh "$work/candidate"
node tools/segments/verify.mjs "$work/results" issue
