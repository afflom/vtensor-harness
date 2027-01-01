#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
recipe=tools/quotient/qualify.sh
bash -c "$(sed '/^bash tools\/quotient\/build.sh/,$d' "$recipe")" "$recipe" "$upstream" "$work"
node tools/frontier/verify.mjs "$work/results" compile
bash tools/column-domain/build.sh "$upstream" "$work/wasm"
bash tools/column-domain/measure.sh "$work"
bash tools/column-domain/confirm.sh "$work"
bash tools/grid-index/diagnose.sh "$upstream" "$work"
node tools/column-domain/verify.mjs "$work/results" issue
node tools/column-domain/report.mjs "$work/results" >"$work/results/README.md"
