#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
model=$(realpath "${3:?local Prism image directory}")
test -z "$(ls -A "$work")"
node tools/reader-join/admit.mjs
node tools/continuity-bound/verify.mjs prism/continuity-bound
# Reproduce the installed numerical module before specializing publication.
stage=tools/quotient/qualify.sh
bash -c "$(sed '/^cmp /,$d' "$stage")" "$stage" "$source" "$work"
cp prism/linear-use/emission.json "$work/results/"
bash tools/linear-use/build.sh "$source" "$work"
bash tools/reader-join/build.sh "$source" "$work"
out=$work/results
node tools/image/check.mjs "$model" > "$out/grant.json"
node tools/reader-join/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/coefficient-grant/probe.mjs@' "$stage")" "$stage" "$work" "$model"
node tools/reader-join/verify.mjs "$out" issue
