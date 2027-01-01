#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
out=$work/results
node tools/frontier/verify.mjs "$out" compile
cp -a "$work/control" "$work/candidate"
node tools/visit-price/site.mjs "$work/candidate"
bash tools/visit-price/measure.sh "$work"
node tools/visit-price/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
node tools/visit-price/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/visit-price/verify.mjs "$out"
node tools/visit-price/report.mjs "$out" > "$out/README.md"
