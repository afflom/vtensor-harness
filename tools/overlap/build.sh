#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath -m "${1:?new release tree}")
parent=$(realpath "${2:?authenticated predecessor}")
node tools/cohort/materialize.mjs "$tree"
mkdir -p "$tree/.local"
node tools/overlap/retirement.mjs "$tree" control > "$tree/.local/control.json"
(cd "$tree" && node tools/overlap/prepare.mjs)
node tools/overlap/retirement.mjs "$tree" > "$tree/.local/retirement.json"
node tools/overlap/check.mjs "$tree"
bash tools/overlap/package.sh "$tree" "$parent"
