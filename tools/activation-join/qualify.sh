#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
model=$(realpath "${2:?verified model directory}")
work=$(realpath "${3:?empty scratch}")
test -z "$(ls -A "$work")"
node tools/activation-join/admit.mjs
stage=tools/shell/build.sh
bash -c "$(sed '/^bash tools\/equations\/site.sh /,$d' "$stage")" "$stage" "$upstream" "$work"
node tools/headers/control.mjs "$work"
node tools/image/check.mjs "$model" > "$work/results/grant.json"
cmp "$work/results/grant.json" prism/cover/grant.json
mkdir "$work/numeric"
stage=tools/affine-dot/qualify.sh
bash -c "$(sed '/^bash tools\/affine-dot\/build.sh /,$d' "$stage")" "$stage" "$upstream" "$work/numeric"
bash tools/column-loan/build.sh "$work/numeric" "$model"
bash tools/activation-join/build.sh "$work"
for task in integrity worker ui;do
  bash tools/activation-join/measure.sh "$work" "$model" "$task"
done
