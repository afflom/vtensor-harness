#!/usr/bin/env bash
# Replay the published lifecycle executable locally. The remote issuer
# validates a closed, digest-only envelope before submitting the graph.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty scratch directory}")
out=$work/results
stage=tools/residual/control.sh
grep -Fxq 'node tools/frontier/verify.mjs "$work/results" compile' "$stage"
bash -c "$(sed 's@^node tools/frontier/verify.mjs .* compile$@cp prism/linear-use/emission.json "$work/results/emission.json"@' "$stage")" "$stage" "$1" "$work"
bash tools/column-fibres/build.sh "$1" "$work"
bash tools/column-fibres/measure.sh "$work"
node tools/column-fibres/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/column-fibres/verify.mjs "$out" replay
