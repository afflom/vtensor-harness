#!/usr/bin/env bash
# Static instruction sites, NOT dynamic traffic. In particular a v128.load
# here means a full vector, not a narrowing input load or a table lane.
set -euo pipefail
for file in "$@";do
  digest=$(sha256sum "$file" | cut -d' ' -f1)
  wasm-tools print "$file" | LC_ALL=C awk -v hash="$digest" '
    /^  \(func / {keep=($2 ~ /^\$prism_compact_(s|xxs)$/);if(keep) name=substr($2,2)}
    keep && $1=="i32x4.dot_i16x8_s" {dots[name]++}
    keep && $1=="memory.copy" {copies[name]++}
    keep && $1=="v128.load" {loads[name]++}
    keep && $1=="v128.store" {stores[name]++}
    END {for(k in dots)print hash,k,copies[k]+0,loads[k]+0,stores[k]+0,dots[k]}' | sort
done | jq -Rn '[inputs|split(" ")|{module:.[0],symbol:.[1],copies:(.[2]|tonumber),loads:(.[3]|tonumber),stores:(.[4]|tonumber),dots:(.[5]|tonumber)}]'
