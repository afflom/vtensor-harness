#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
out=$work/results
cp prism/cut-price/emission.json "$out/emission.json"
cp -a "$work/control" "$work/candidate"
node tools/shard-grant/site.mjs "$work/candidate"
bash tools/shard-grant/measure.sh "$work"
node tools/shard-grant/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
node tools/shard-grant/confirm.mjs "$out" prepare
node tools/shard-grant/confirm.mjs issue <"$out/protocol-graph.json" >"$out/protocol.json"
bash tools/shard-grant/confirm.sh "$work"
if jq -e '.promote' "$out/selection.json" >/dev/null;then
  node tools/pins/package.mjs "$work/candidate"
  bash tools/equations/site.sh "$work/candidate"
  echo "Stage the qualified build in a clean release checkout before verifying its live assets."
  exit 0
fi
node tools/shard-grant/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs <"$out/graph.json" >"$out/equivalence.json"
node tools/shard-grant/verify.mjs "$out"
node tools/shard-grant/report.mjs "$out" > "$out/README.md"
