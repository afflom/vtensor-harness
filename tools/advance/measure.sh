#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?staged control and candidate}")
out="$work/results"
for task in generation prefill;do
  node tools/advance/trial.mjs "$work/control" "$work/candidate" "$task" forward >"$out/forward-$task.jsonl"
done
node tools/advance/confirm.mjs "$out" prepare
