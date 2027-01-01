#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
recipe=tools/quotient/qualify.sh
bash -c "$(sed '/^bash tools\/quotient\/build.sh/,$d' "$recipe")" "$recipe" "$upstream" "$work"
node tools/frontier/verify.mjs "$work/results" compile
bash tools/linear-use/build.sh "$upstream" "$work"
bash tools/linear-use/measure.sh "$work"
bash tools/linear-use/inspect.sh "$work"
bash tools/column-domain/confirm.sh "$work"
bash tools/linear-use/diagnose.sh "$upstream" "$work"
node tools/linear-use/verify.mjs "$work/results" issue
node tools/linear-use/report.mjs "$work/results" >"$work/results/README.md"
