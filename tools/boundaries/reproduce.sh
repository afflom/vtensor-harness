#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
original=$(realpath "${1:?verified browser tree with factor WASM}")
work=$(realpath -m "${2:?new scratch directory}")
mkdir "$work" "$work/results"
for build in control candidate;do
  bash tools/successors/stage.sh "$original" "$work/$build"
  for phase in access prefix chain origin idle components placement;do
    node "tools/$phase/site.mjs" "$work/$build"
  done
done
node tools/boundaries/site.mjs "$work/candidate"
node tools/boundaries/archive.mjs "${3:?parent Git revision}" > "$work/results/sources.json"
cmp "$work/results/sources.json" prism/boundaries/sources.json
for side in candidate control;do
  node tools/residence/browser.mjs "$work/$side" "$work/$side-1.json"
done
for side in control candidate;do
  node tools/residence/browser.mjs "$work/$side" "$work/$side-2.json"
done
node tools/boundaries/compare.mjs "$work"/{candidate-1,control-1,control-2,candidate-2}.json > "$work/results/observations.json"
node tools/boundaries/suite.mjs "$work/candidate" "$work/results/lifecycle.json"
bash tools/equations/site.sh "$work/candidate"
bash pages/stage.sh "$work/candidate"
node tools/boundaries/verify.mjs "$work/results" issue
