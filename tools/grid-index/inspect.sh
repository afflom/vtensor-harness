#!/usr/bin/env bash
# Count static address and arithmetic instructions, including unrolled copies.
set -euo pipefail
wasm-tools print "${1:?linked module}" | LC_ALL=C awk '
  /^  \(func / {
    active=($2 ~ /^\$prism_compact_(s|xxs)$/)
    if(active) key=substr($2,2)
  }
  active && ($1 ~ /^(i32\.(shl|shr_u|or|and|load8_u)|i16x8\.(extract_lane_u|shl|mul)|i32x4\.dot_i16x8_s|v128\.(load32_lane|load64_zero|and|or)|i8x16\.shuffle)$/) { count[key" "$1]++ }
  END {for(i in count)print i,count[i]}' | sort | jq -Rn 'reduce inputs as $line ({}; ($line|split(" ")) as $r | .[$r[0]][$r[1]]=($r[2]|tonumber))'
