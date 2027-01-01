#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?staged control and candidate}")
out="$work/results"
# Reverse workload order with worker order, preserving every fresh launch.
for order in forward mirror; do
  tasks=(generation prefill)
  if [[ $order = mirror ]];then tasks=(prefill generation);fi
  for task in "${tasks[@]}";do
    node tools/family-grant/trial.mjs "$work/control" "$work/candidate" "$task" "$order" >"$out/$order-$task.jsonl"
  done
done
for task in generation prefill;do
  jq -s . "$out/forward-$task.jsonl" "$out/mirror-$task.jsonl" >"$out/$task.json"
done
