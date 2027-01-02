#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
bundle=$(realpath "${2:?offline Prism bundle}")
work=$(realpath "${3:?empty work directory}")
bash tools/shell/build.sh "$source" "$work"
out="$work/results"
node tools/image/check-bundle.mjs "$bundle" > "$out/verified.json"
node tools/image/offline.mjs "$work/control" "$bundle" "$out/offline.json"
for task in prefill stream; do
  file="$out/$task.json"
  node tools/live-columns/probe.mjs "$work" control "$task" "$file" "$bundle/model"
  mv "$file.samples" "$out/$task-samples.json"
done
node tools/live-columns/verify.mjs "$out" inspect
