#!/usr/bin/env bash
set -euo pipefail
work=$(realpath "${1:?qualification directory}")
file=$work/candidate/esm/wasm/wllama.wasm
digest=$(jq -er '.providers[1].module' "$work/results/rows.json")
printf '%s  %s\n' "$digest" "$file" | sha256sum -c -
wasm-tools print "$file" | LC_ALL=C awk '/^  \(func / {keep=($2 ~ /^\$prism_compact_(s|xxs)$/)}keep' > "$work/results/compact.wat"
