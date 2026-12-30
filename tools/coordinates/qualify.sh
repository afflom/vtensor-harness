#!/usr/bin/env bash
# Price a disclosed key domain on the same machine as the delivery tests.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?newly compiled native tree required}")
out=${2:?new evidence directory required}
prior=$(realpath "${3:?admitted previous vTensor library required}")
keys=${4:?number of keys for the single-query experiment required}
bash tools/words/qualify.sh "$tree" "$out"
node tools/resolution/compare.mjs "$tree/.local/build/native" "$prior" \
  "$tree/.local/build/provider/release/libvtensor_backend.so" "$keys" >"$out/index.json"
node tools/coordinates/compare.mjs "$tree/.local/build/native" "$prior" "$tree/.local/build/provider/release/libvtensor_backend.so" >"$out/views.json"
node tools/coordinates/verify.mjs "$out" issue
