#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
stage=tools/affine-dot/build.sh
grep -Fxq 'node tools/affine-dot/lower.mjs "$root" "$work/results" > "$work/results/affine-dot.json"' "$stage"
bash -c "$(sed '/^node tools\/affine-dot\/lower.mjs /a node tools/grid-translation/lower.mjs "$root" "$work/results" > "$work/results/composition.json"' "$stage")" "$stage" "$work"
bash tools/grid-translation/measure.sh "$work" "$2"
