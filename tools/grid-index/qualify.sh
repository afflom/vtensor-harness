#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama build}")
work=$(realpath "${2:?empty scratch directory}")
recipe=tools/quotient/qualify.sh
bash -c "$(sed '/^bash tools\/quotient\/build.sh/,$d' "$recipe")" "$recipe" "$upstream" "$work"
bash tools/grid-index/build.sh "$work/wasm"
bash tools/grid-index/measure.sh "$work"
bash tools/grid-index/confirm.sh "$work"
bash tools/grid-index/diagnose.sh "$upstream" "$work"
node tools/grid-index/verify.mjs "$work/results" compare
