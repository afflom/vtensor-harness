#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
native=$(realpath "${1:?Linux tree}")
web=$(realpath "${2:?browser tree}")
out=${3:?new evidence directory}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
# Derive the production state extent and the adjacent tail cases.
d=$(node -p 'require("./prism/trunk.json").parameters.d')
((d>0))
sizes=("$d" "$((d+1))")
if ((d>1)); then sizes=("$((d-1))" "${sizes[@]}"); fi
node tools/ordering/pressure.mjs "$native"
bash tools/words/qualify.sh "$native" "$out"
node tools/equations/browser.mjs "$web" "$out/browser.json"
PRISM_BROWSER_ABI="$web/activations/src/lib.rs" bash tools/lanes/check.sh "${sizes[@]}" \
  >"$tmp/linux" 2>"$tmp/wasm" || { cat "$tmp/wasm" >&2; exit 1; }
node tools/stream/compare.mjs "$out" "$web" lanes <"$tmp/linux"
control="$web/control.wasm"
candidate="$web/esm/wasm/wllama.wasm"
node tools/stream/fresh.mjs "$web" "$control" "$candidate" "$candidate" "$control" >"$tmp/fresh"
node tools/stream/evidence.mjs prism/stream "$out" "$tmp/linux" "$tmp/wasm" "$tmp/fresh" "$out/comparison.json"
node tools/lanes/verify.mjs "$out" issue
