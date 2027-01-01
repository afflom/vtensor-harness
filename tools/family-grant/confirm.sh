#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?measured browser tree}")
out=$work/results
node tools/family-grant/confirm.mjs "$out" admit
mkdir "$out/confirmation"
for order in forward mirror;do
  tasks=(prefill generation)
  if [[ $order = mirror ]];then tasks=(generation prefill);fi
  for task in "${tasks[@]}";do
    node tools/family-grant/trial.mjs "$work/control" "$work/candidate" "$task" "$order" >"$out/confirmation/$order-$task.jsonl"
  done
done
for task in generation prefill;do
  jq -s . "$out/confirmation/forward-$task.jsonl" "$out/confirmation/mirror-$task.jsonl" >"$out/confirmation/$task.json"
done
node tools/family-grant/confirm.mjs "$out"
