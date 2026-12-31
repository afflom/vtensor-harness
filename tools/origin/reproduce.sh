#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?verified upstream UI}")
dir=$(realpath -m "${2:?new qualification directory}")
mkdir "$dir"
mkdir "$dir/results"
bash tools/successors/stage.sh "$source" "$dir/ui"
for law in access prefix chain origin;do node "tools/$law/site.mjs" "$dir/ui";done
node tools/origin/measure.mjs "$source" point after before > "$dir/point.jsonl"
node tools/origin/measure.mjs "$source" coding before after after before > "$dir/coding.jsonl"
node tools/origin/suite.mjs "$dir/ui" "$dir/results/browser.json"
bash tools/equations/site.sh "$dir/ui"
bash pages/stage.sh "$dir/ui"
node tools/origin/verify.mjs "$dir/results" "$dir/point.jsonl" "$dir/coding.jsonl"
