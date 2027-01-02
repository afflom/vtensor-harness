#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
model=$(realpath "${3:?local Prism image directory}")
test -z "$(ls -A "$work")"
node tools/graph-cost/admit.mjs
node tools/continuity-bound/verify.mjs prism/continuity-bound
# Reproduce the installed numerical module before adding any observations.
stage=tools/quotient/qualify.sh
bash -c "$(sed '/^cmp /,$d' "$stage")" "$stage" "$source" "$work"
cp prism/linear-use/emission.json "$work/results/"
bash tools/linear-use/build.sh "$source" "$work"
bash tools/graph-cost/build.sh "$source" "$work"
node tools/graph-cost/protocol.mjs "$work/results"
for task in prefill stream;do
  node tools/graph-cost/probe.mjs "$work" candidate "$task" "$work/results/$task.json" "$model"
done
node tools/graph-cost/verify.mjs "$work/results" issue
