#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?prepared release}
out=${2:?new evidence directory}
node tools/overlap/readers.mjs "$tree"
bash tools/workspace/verify.sh "$tree" "$out"
cp "$tree/.local/"{control,retirement}.json "$out/"
node tools/overlap/check.mjs "$tree" > "$out/barriers.json"
cp "$tree/prism/"{emission,flow}.json "$out/"
node tools/overlap/parent.mjs contractions "$out"
(cd "$tree" && node tools/continuity/probe.mjs) > "$out/probe.json"
node tools/continuity/verify.mjs "$out" issue
node tools/cohort/trial.mjs "$tree/.local/prism" > "$out/branches.json"
