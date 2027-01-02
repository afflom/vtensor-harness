#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
model=$(realpath "${3:?local Prism image directory}")
test -z "$(ls -A "$work")"
out=$work/results
node tools/packed-order/admit.mjs
node tools/continuity-bound/verify.mjs prism/continuity-bound
stage=tools/quotient/qualify.sh
bash -c "$(sed '/^cmp /,$d' "$stage")" "$stage" "$source" "$work"
cp prism/linear-use/emission.json "$out/"
bash tools/linear-use/build.sh "$source" "$work"
node tools/image/check.mjs "$model" >"$out/grant.json"
cmp prism/cover/grant.json "$out/grant.json"
node tools/packed-order/oracle.mjs >"$out/oracle.json"
cmp prism/coefficient-grant/oracle.json "$out/oracle.json"
bash tools/packed-order/build.sh "$work" "$model"
node tools/packed-order/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/coefficient-grant/probe.mjs@' "$stage")" "$stage" "$work" "$model"
node tools/packed-order/verify.mjs "$out" issue
