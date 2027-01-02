#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty scratch directory}")
out=$work/results
# Reproduce the exact shipped worker, sealed admission WASM and numerical module.
base=tools/grid-sign/qualify.sh
bash -c "$(sed '/^bash tools\/grid-sign\/build.sh/,$d' "$base")" "$base" "$1" "$work"
bash tools/zip/run.sh "$work" build
bash tools/zip/run.sh "$work" measure
node tools/port-overlap/confirm.mjs issue <"$out/protocol-graph.json" >"$out/protocol.json"
bash tools/zip/run.sh "$work" confirm "$1"
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/zip/verify.mjs "$out" replay
