#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
out="$work/results"
node tools/pins/package.mjs "$work/control"
cp src/prism/volume.mjs "$work/control/"
cp -a "$work/control" "$work/candidate"
node tools/destination/site.mjs "$work/candidate"
node tools/destination/suite.mjs "$work/candidate" "$out/lifecycle.json"
bash tools/destination/measure.sh "$work"
node tools/port-overlap/confirm.mjs issue <"$out/protocol-graph.json" >"$out/protocol.json"
bash tools/destination/confirm.sh "$work"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
node tools/destination/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/destination/verify.mjs "$out"
