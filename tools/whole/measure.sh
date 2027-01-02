#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
out=$work/results
src=$(realpath "$2")
node tools/whole/verify.mjs "$out"
for task in gap damage prefill lifecycle; do
  if [[ -e "$out/$task.json" ]];then continue;fi
  node tools/whole/probe.mjs "$work" control "$task" "$out/$task.json" "$src" > "$out/$task.log" 2>&1 ||
    { tail -18 "$out/$task.log" |cut -c1-170;exit 1; }
  echo "$task"
done
node tools/whole/evidence.mjs "$out" issue
