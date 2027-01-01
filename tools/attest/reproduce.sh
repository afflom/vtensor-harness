#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?verified UI source}")
work=$(realpath -m "${2:?new directory}")
mkdir "$work"
mkdir "$work/results"
bash tools/successors/stage.sh "$source" "$work/control"
for law in access prefix chain origin idle components; do
  node "tools/$law/site.mjs" "$work/control"
done
cp -a "$work/control" "$work/candidate"
mkdir -p "$work/candidate/src/workers-code"
cp "$source/src/workers-code/llama-cpp.js" "$work/candidate/src/workers-code/"
node tools/attest/lower.mjs "$work/emitter" "$work/candidate"
node tools/attest/trial.mjs "$work/control" "$work/candidate" >"$work/pairs.jsonl"
node tools/attest/verify.mjs "$work/results" measure "$work/pairs.jsonl" "$work/candidate"
node tools/attest/verify.mjs "$work/results" issue
