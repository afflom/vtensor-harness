#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?newly compiled native tree required}")
out=${2:?new evidence directory required}
prior=$(realpath "${3:?admitted previous vTensor library required}")
node tools/ordering/pressure.mjs "$tree"
bash tools/words/qualify.sh "$tree" "$out"
node tools/ordering/compare.mjs "$tree/.local/build/native" "$prior" \
  "$tree/.local/build/provider/release/libvtensor_backend.so" >"$out/ranking.json"
node tools/ordering/verify.mjs "$out" issue
