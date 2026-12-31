#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?prepared release tree}
out=${2:?new evidence directory}
node tools/cohort/check.mjs "$tree" >&2
bash tools/workspace/verify.sh "$tree" "$out"
cp "$tree/prism/"{emission,flow}.json "$out/"
node tools/cohort/contractions.mjs "$out"
(cd "$tree" && node tools/continuity/probe.mjs) > "$out/probe.json"
node tools/continuity/verify.mjs "$out" issue
