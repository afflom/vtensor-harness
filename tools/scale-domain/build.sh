#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=tools/packed-order/build.sh
grep -q '^const symbols=derive().map' "$stage"
bash -c "$(sed -e 's@tools/packed-order/lower.mjs@tools/scale-domain/lower.mjs@g' \
  -e 's/const symbols=derive().map/const symbols=derive().families.map/' "$stage")" "$stage" "$@"
