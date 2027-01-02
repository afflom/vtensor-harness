#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?staged control and candidate}")
out="$work/results"
node tools/advance/confirm.mjs "$out" admit
for task in prefill generation;do
  node tools/advance/trial.mjs "$work/control" "$work/candidate" "$task" mirror >"$out/mirror-$task.jsonl"
done
node tools/advance/confirm.mjs "$out" decide
