#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
native=$(realpath "${1:?Linux tree}")
web=$(realpath "${2:?browser tree}")
out=${3:?new evidence directory}
node tools/ordering/pressure.mjs "$native"
bash tools/words/qualify.sh "$native" "$out"
node tools/equations/browser.mjs "$web" "$out/browser.json"
shift 3
PRISM_BROWSER_ABI="$web/activations/src/lib.rs" bash tools/stream/check.sh "$@" | node tools/stream/compare.mjs "$out" "$web"
node tools/stream/verify.mjs "$out" issue
