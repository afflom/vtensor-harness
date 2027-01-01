#!/usr/bin/env bash
# Count only completed copies inside the two private compact entries.
# The witness instance is never used for timing or delivery.
set -euo pipefail
work=$(realpath "${1:?verification directory}")
file=$work/control/esm/wasm/wllama.wasm
wasm-tools print "$file" | LC_ALL=C awk '
  /^  \(func / {keep=($2 ~ /^\$prism_compact_(s|xxs)$/)}
  /^\)$/ { print "  (global $loanBytes (export \"loanBytes\") (mut i64) (i64.const 0))" }
  { print }
  keep && $1=="memory.copy" {
    if (op!="i32.const" || !bytes) exit 1
    print "global.get $loanBytes\ni64.const " bytes "\ni64.add\nglobal.set $loanBytes"
    found++
  }
  keep { op=$1; bytes=$2 }
  END { if(!found) exit 1 }
' | wasm-tools parse - -o "$work/witness.wasm"
node --experimental-wasm-jspi tools/loan/witness.mjs "$work/control" "$work/witness.wasm" > "$work/results/witness.json"
