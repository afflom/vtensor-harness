#!/usr/bin/env bash
# Replay the published lifecycle executable locally. Both remote issuers
# validate closed, digest-only envelopes before submitting their graphs.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty scratch directory}")
out=$work/results
stage=tools/residual/control.sh
grep -Fxq 'node tools/frontier/verify.mjs "$work/results" compile' "$stage"
bash -c "$(sed 's@^node tools/frontier/verify.mjs .* compile$@cp prism/linear-use/emission.json "$work/results/emission.json"@' "$stage")" "$stage" "$1" "$work"
bash tools/grid-step/build.sh "$1" "$work"
node tools/grid-step/check.mjs
bash tools/grid-step/measure.sh "$work"
node tools/grid-step/verify.mjs "$out" prepare
node tools/port-overlap/confirm.mjs issue <"$out/protocol-graph.json" >"$out/protocol.json"
bash tools/grid-step/confirm.sh "$work"
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/grid-step/verify.mjs "$out" replay
node tools/grid-step/report.mjs "$out" >"$out/README.md"
