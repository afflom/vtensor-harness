#!/usr/bin/env bash
set -euo pipefail
# The graph owns the dictionary. Resolve its read-only span ABI independently
# at both lookup consumers before offering scratch in the isolated instance.
wasm-tools print "$1" | LC_ALL=C awk '
  /^  \(func / {
    keep=($2 ~ /^\$prism_(compact|iq3|lookup)_(s|xxs)$/)
    if(keep) {
      key=substr($2,2)
      gsub(/[^0-9]/,"",$3)
      ids[key]=$3
    }
  }
  keep && $1=="i32x4.dot_i16x8_s" {dots[key]++}
  keep && $1=="i16x8.mul" {muls[key]++}
  keep && $1 ~ /^i16x8.extmul_.*_i8x16_s$/ {ext[key]++}
  keep && key ~ /^prism_lookup_/ {text[key]=text[key] " " $1 ($2!="" ? " " $2 : "")}
  END {for(k in ids) print k,ids[k],dots[k]+0,muls[k]+0,ext[k]+0,text[k]}' | sort
