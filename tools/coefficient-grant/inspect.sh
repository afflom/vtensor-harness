#!/usr/bin/env bash
set -euo pipefail
# Resolve all numerical modules through the indirect function table.
# The binding narrows these to the checked families after linking.
wasm-tools print "$1" | LC_ALL=C awk '
  /^  \(func / {
    keep=$2 ~ /^\$prism_q[[:digit:]]+_k$/
    if(keep){ key=substr($2,2); gsub(/[^0-9]/,"",$3); names[key]=$3 }
  }
  keep && $1=="i32x4.dot_i16x8_s" {dots[key]++}
  keep && $1=="memory.copy" {copies[key]++}
  keep && $1=="i8x16.shuffle" {shuffle[key]++}
  END {for(k in names) print k,names[k],dots[k]+0,copies[k]+0,shuffle[k]+0}' | sort
