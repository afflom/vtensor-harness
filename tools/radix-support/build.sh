#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?verified browser control}")
stage=tools/occupied/build.sh
grep -Fxq 'node tools/occupied/lower.mjs "$work/wasm" > "$out/program.json"' "$stage"
bash -c "$(sed 's@tools/occupied/lower.mjs@tools/radix-support/lower.mjs@' "$stage")" "$stage" "$work"
bash tools/occupied/oracle.sh "$work"
node tools/radix-support/inspect.mjs "$work/control" "$work/candidate" >"$work/results/inspection.json"
