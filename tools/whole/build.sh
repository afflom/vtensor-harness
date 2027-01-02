#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch directory}")
stage=tools/shell/build.sh
grep -Fxq 'node tools/shell/lower.mjs "$ui"' "$stage"
bash -c "$(sed '/^node tools\/shell\/lower.mjs /a node tools/whole/site.mjs "$ui" > "$work/results/whole.json"' "$stage")" "$stage" "$source" "$work"
