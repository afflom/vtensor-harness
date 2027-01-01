#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?staged control and candidate}")
out=$work/results
for task in prefill generation;do
  for order in forward mirror;do
    node tools/leaf-join/trial.mjs "$work/control" "$work/candidate" "$task" "$order"
  done | jq -s . >"$out/$task.json"
done
node tools/leaf-join/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
