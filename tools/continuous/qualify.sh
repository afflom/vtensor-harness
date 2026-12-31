#!/usr/bin/env bash
# Both materializations must already have been built and the site staged.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?native tree}
web=${2:?browser tree}
out=${3:?new evidence directory}
node tools/ordering/pressure.mjs "$tree"
bash tools/words/qualify.sh "$tree" "$out"
node tools/continuous/measure.mjs "$web" "$out/browser.json"
node tools/continuous/verify.mjs "$out" "$tree/.local/build/provider/release/libvtensor_backend.so" "$tree"
