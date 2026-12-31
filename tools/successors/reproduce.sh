#!/usr/bin/env bash
# Recreate the browser release from a prepared predecessor in a clean checkout.
set -euo pipefail
cd "$(dirname "$0")/../.."
prior=$(realpath "${1:?prepared Wllama UI with dependencies}")
work=$(realpath -m "${2:?new output directory}")
mkdir "$work"
mkdir "$work/results"
bash tools/successors/stage.sh "$prior" "$work/app"
for task in coding point; do
  node tools/successors/measure.mjs "$prior" "$task" > "$work/$task.jsonl"
done
node tools/successors/suite.mjs "$work/app" "$work/results/browser.json"
bash tools/equations/site.sh "$work/app"
bash pages/stage.sh "$work/app"
node tools/successors/verify.mjs "$work/results" "$work"
