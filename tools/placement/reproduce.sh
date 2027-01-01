#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?verified upstream UI}")
dir=$(realpath -m "${2:?new qualification directory}")
mkdir "$dir"
mkdir "$dir/results"
bash tools/successors/stage.sh "$source" "$dir/ui"
for law in access prefix chain origin idle components;do node "tools/$law/site.mjs" "$dir/ui";done
node tools/placement/trace.mjs "$dir/ui" "$dir/control.json"
node tools/placement/site.mjs "$dir/ui"
node tools/placement/trace.mjs "$dir/ui" "$dir/exact.json"
node tools/placement/compare.mjs "$dir/results/observations.json" "$dir/control.json" "$dir/exact.json"
node tools/placement/suite.mjs "$dir/ui" "$dir/results/lifecycle.json"
bash tools/equations/site.sh "$dir/ui"
bash pages/stage.sh "$dir/ui"
node tools/placement/verify.mjs "$dir/results" issue
