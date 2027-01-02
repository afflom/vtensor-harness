#!/usr/bin/env bash
set -euo pipefail
wasm-tools print "$1" | LC_ALL=C awk '
  /^  \(func / {
    keep=$2=="$prism_hyper" || $2=="$prism_activations::ops::exponential"
    if(keep){name=substr($2,2);gsub(/[^0-9]/,"",$3);indexOf[name]=$3}
  }
  keep && $1=="i64.div_u" {divs[name]++}
  keep && $1=="i64.rem_u" {rems[name]++}
  keep && $1=="loop" {loops[name]++}
  keep && $1=="call" && $2=="$prism_activations::ops::exponential" {calls[name]++}
  END{for(k in indexOf)print k,indexOf[k],divs[k]+0,rems[k]+0,loops[k]+0,calls[k]+0}' | sort
