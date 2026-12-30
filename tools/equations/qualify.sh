#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
native=$(realpath "${1:?Linux tree}")
web=$(realpath "${2:?browser tree}")
out=${3:?new evidence directory}
node tools/ordering/pressure.mjs "$native"
bash tools/words/qualify.sh "$native" "$out"
node tools/equations/browser.mjs "$web" "$out/browser.json"
bash tools/equations/check.sh | node tools/equations/compare.mjs "$out"
node tools/equations/verify.mjs "$out" issue
