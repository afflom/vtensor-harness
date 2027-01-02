#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty scratch}")
model=$(realpath "${3:?offline image directory}")
test -z "$(ls -A "$work")"
node tools/publication-cut/admit.mjs
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$1" "$work"
node tools/image/check.mjs "$model" >"$work/results/grant.json"
node tools/publication-cut/verify.mjs "$work/results" commit
for task in gap damage lifecycle prefill stream;do
  node tools/publication-cut/trial.mjs "$work" candidate "$task" "$work/results/$task.json" "$model"
done
node tools/publication-cut/verify.mjs "$work/results" issue
