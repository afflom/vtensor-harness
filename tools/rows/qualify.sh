#!/usr/bin/env bash
# Do not overlap the team timing run with the cross-release inference.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?prepared Linux application}")
out=$(realpath -m "${2:?new directory}")
prior=$(realpath "${3:?authenticated previous executable}")
bash tools/workspace/verify.sh "$tree" "$out"
node tools/witness/fixtures.mjs "$tree" readers > "$out/readers.jsonl"
node tools/witness/fixtures.mjs "$tree" check > "$out/barriers.json"
node tools/witness/fixtures.mjs "$tree" cleanup > "$out/cleanup.json"
node tools/witness/check.mjs "$tree" > "$out/leases.json"
node tools/overlap/retirement.mjs "$tree" > "$out/retirement.json"
cp "$tree/prism/"{emission,flow}.json "$out/"
node tools/rows/parent.mjs contractions "$out"
(cd "$tree" && node tools/continuity/probe.mjs) > "$out/probe.json"
node tools/continuity/verify.mjs "$out" issue
node tools/rows/parent.mjs trial "$tree/.local/prism" > "$out/branches.json"
node tools/rows/parent.mjs upgrade "$tree" "$prior" > "$out/upgrade.json"
node tools/rows/check.mjs "$tree" > "$out/scheduling.json"
node tools/rows/retention.mjs "$tree" > "$out/retention.json"
node tools/rows/trial.mjs "$prior" > "$out/control.json"
node tools/rows/trial.mjs "$tree/.local/prism" > "$out/joined.json"
node tools/rows/verify.mjs "$out" issue "$tree/.local/prism"
