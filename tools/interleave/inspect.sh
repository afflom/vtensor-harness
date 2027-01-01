#!/usr/bin/env bash
# Only the three grouped K programs and the shared integer fold. Include
# inlined copies and keep address-independent counts of emitted instructions.
set -euo pipefail
wasm-tools print "${1:?WASM file}" | LC_ALL=C awk '
  /^  \(func / { visit = ($2 ~ /^\$prism_q[456]_k$/ || $2 ~ /^\$<prism_acti.*>::apply$/) }
  visit && ($1 ~ /^v128\.load8_/ || $1 == "i32x4.dot_i16x8_s" || $1 == "i8x16.shuffle") {count[$1]++}
  END {
    printf "{\"lane\":%d,\"splat\":%d,\"dot\":%d,\"shuffle\":%d}\n",count["v128.load8_lane"],count["v128.load8_splat"],count["i32x4.dot_i16x8_s"],count["i8x16.shuffle"]
  }'
