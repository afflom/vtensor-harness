#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
folder=$(realpath "$2")
out=$work/results
for task in damage gap missing; do
  node tools/cover/trial.mjs "$work" candidate "$task" "$out/$task.json"
done
node tools/cover/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/cover/trial.mjs "$work" candidate lifecycle "$out/lifecycle.json" "$folder"
node tools/package-source/site.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
cp config.json "$work/candidate/examples/main/dist/"
node tools/cover/browser.mjs "$work/candidate/examples/main/dist" "$out"
node tools/package-source/chat.mjs "$work/candidate" "$folder" "$out/chat.json"
