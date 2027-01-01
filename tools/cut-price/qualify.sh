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
node tools/cut-price/site.mjs "$work/candidate"
bash tools/cut-price/measure.sh "$work"
node tools/cut-price/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
node tools/cut-price/verify.mjs "$out" issue
node tools/cut-price/report.mjs "$out" > "$out/README.md"
