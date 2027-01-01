#!/usr/bin/env bash
# Resolve table members by the symbols of each linked artifact. No fixed
# function number, exported test hook or relinking for measurement.
set -euo pipefail
wasm-tools print "${1:?browser WASM}" | LC_ALL=C awk '
  /^  \(func / {
    keep = ($2 ~ /^\$prism_(compact|iq3)_(s|xxs)$/)
    if(keep) {
      key=substr($2,2)
      gsub(/[^0-9]/,"",$3)
      indexOf[key]=$3
    }
  }
  keep && $1=="i32x4.dot_i16x8_s" {dots[key]++}
  keep && $1=="i16x8.mul" {muls[key]++}
  keep && $1 ~ /^i16x8.extmul_.*_i8x16_s$/ {ext[key]++}
  END {for(k in indexOf) print k,indexOf[k],dots[k]+0,muls[k]+0,ext[k]+0}' | sort
