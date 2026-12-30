#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?compiled native tree required}")
out=${2:?new evidence directory required}
node tools/ordering/pressure.mjs "$tree"
bash tools/words/qualify.sh "$tree" "$out"
node tools/readiness/check.mjs "$tree" >"$out/layouts.json"
node tools/readiness/verify.mjs "$out" issue
