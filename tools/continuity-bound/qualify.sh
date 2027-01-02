#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared browser tree}")
work=$(realpath "${2:?empty directory}")
model=$(realpath "${3:?offline model folder}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
node tools/continuity-bound/lower.mjs "$work"
node tools/continuity-bound/verify.mjs "$work/results" commit
for arm in candidate control; do
  node tools/continuity-bound/observe.mjs "$work" "$arm" stream "$work/results/$arm.json" "$model"
done
node tools/continuity-bound/verify.mjs "$work/results" issue
