#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
pkg=$(realpath "${2:?verified model folder}")
work=$(realpath "${3:?empty work directory}")
sources=$(realpath "${4:?original checkpoint directory}")
test -z "$(ls -A "$work")"
out="$work/results"
bash tools/shell/build.sh "$upstream" "$work"
node tools/headers/control.mjs "$work"
cp -a "$work/control" "$work/candidate"
node tools/ordered/lower.mjs "$work/candidate" > "$out/binding.json"
bash tools/headers/site.sh "$work"
node tools/ordered/prepare.mjs "$work" "$pkg" "$sources"
trap 'rm -rf -- "$work/ordered"' EXIT
bash tools/ordered/run.sh "$work" "$pkg" first
node tools/ordered/verify.mjs "$out" commit
bash tools/ordered/run.sh "$work" "$pkg" reverse
node tools/ordered/snapshot.mjs "$work/candidate" "$out/snapshot.json"
for task in gap damage prefill lifecycle stream; do
  node tools/ordered/probe.mjs "$work" candidate "$task" "$out/$task.json" "$work/ordered"
done
node tools/headers/trial.mjs "$work" "$pkg" candidate "$out/volume.json"
node tools/ordered/settle.mjs "$out" issue
