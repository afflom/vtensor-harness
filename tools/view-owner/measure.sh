#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?staged control and candidate}")
out=$work/results
# Both workloads see both orders. Never discard a launch based on its time.
for order in forward mirror;do
  for task in prefill generation;do
    node tools/view-owner/trial.mjs "$work/control" "$work/candidate" "$task" "$order" >"$out/$order-$task.jsonl"
  done
done
for task in prefill generation;do
  jq -s . "$out/forward-$task.jsonl" "$out/mirror-$task.jsonl" >"$out/$task.json"
done
