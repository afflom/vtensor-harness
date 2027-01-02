#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=tools/packed-order/qualify.sh
grep -q '^node tools/packed-order/verify.mjs .* commit$' "$stage"
bash -c "$(sed -e 's@tools/packed-order/@tools/scale-domain/@g' \
  -e '/^bash tools\/scale-domain\/build.sh/a node --experimental-wasm-jspi --js-float16array tools/scale-domain/observe.mjs "$work" "$model" >"$out/meter.json"\nnode --experimental-wasm-jspi --js-float16array tools/scale-domain/challenge.mjs "$work" >"$out/challenge.json"' "$stage")" "$stage" "$@"
