#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
recipe=tools/quotient/qualify.sh
bash -c "$(sed '/^bash tools\/quotient\/build.sh/,$d' "$recipe")" "$recipe" "$upstream" "$work"
node tools/frontier/verify.mjs "$work/results" compile
bash tools/price-scope/build.sh "$upstream" "$work"
bash tools/column-domain/measure.sh "$work"
bash tools/column-domain/confirm.sh "$work"
bash tools/price-scope/diagnose.sh "$upstream" "$work"
node tools/price-scope/verify.mjs "$work/results" issue
node tools/price-scope/report.mjs "$work/results" >"$work/results/README.md"
