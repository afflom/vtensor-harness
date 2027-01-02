#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
pkg=$(realpath "${2:?verified model folder}")
work=$(realpath "${3:?empty work directory}")
test -z "$(ls -A "$work")"
out="$work/results"
bash tools/shell/build.sh "$upstream" "$work"
cp -a "$work/control" "$work/candidate"
node tools/headers/lower.mjs "$work/candidate" > "$out/binding.json"
bash tools/headers/site.sh "$work"
node tools/headers/control.mjs "$work"
node tools/headers/oracle.mjs "$work"
node tools/image/check.mjs "$pkg" > "$out/recovery.json"
bash tools/headers/run.sh "$work" "$pkg" first
node tools/headers/verify.mjs "$out" commit
bash tools/headers/run.sh "$work" "$pkg" reverse
for task in gap damage prefill lifecycle;do
  node tools/headers/numerical.mjs "$work" candidate "$task" "$out/$task.json" "$pkg"
done
node tools/headers/settle.mjs "$out" issue
