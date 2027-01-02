#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama checkout}")
folder=$(realpath "${2:?local package}")
work=$(realpath "${3:?empty scratch directory}")
test -z "$(ls -A "$work")"
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$upstream" "$work"
node tools/pins/package.mjs "$work/control"
cp -a "$work/control" "$work/candidate"
node tools/assembly/lower.mjs "$work/candidate"
out="$work/results"
bash tools/assembly/run.sh "$work" "$folder" first
node tools/assembly/verify.mjs "$out" commit
bash tools/assembly/run.sh "$work" "$folder" reverse
for task in gap damage prefill lifecycle;do
  node tools/assembly/trial.mjs "$work" candidate "$task" "$out/$task.json" "$folder"
done
node tools/assembly/verify.mjs "$out" issue
node tools/assembly/report.mjs "$out" > "$out/README.md"
