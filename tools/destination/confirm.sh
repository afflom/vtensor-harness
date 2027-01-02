#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?staged control and candidate}")
out="$work/results"
node tools/destination/confirm.mjs "$out" admit
for task in prefill generation;do
  node tools/destination/trial.mjs "$work/control" "$work/candidate" "$task" mirror >"$out/mirror-$task.jsonl"
done
node tools/destination/confirm.mjs "$out" decide
