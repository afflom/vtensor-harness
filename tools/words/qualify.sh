#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?native source tree required}
out=${2:?new evidence directory required}
bash tools/workspace/verify.sh "$tree" "$out"
cp "$tree/prism/"{emission,flow}.json "$out/"
node tools/words/verify.mjs "$out" "$tree/.local/build/words.jsonl"
# Resumption is a separate obligation from short numerical and overlap trials.
(
  cd "$tree"
  node tools/continuity/probe.mjs
) > "$out/probe.json"
node tools/continuity/verify.mjs "$out" issue
