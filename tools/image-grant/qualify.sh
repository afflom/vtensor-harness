#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${3:?empty qualification directory}")
package=$(realpath "${2:?model directory}")
out="$work/results"
bash tools/shell/build.sh "$1" "$work"
cp -a "$work/control" "$work/candidate"
node tools/image-grant/site.mjs "$work/candidate"
node --test test/browser-image-grant.test.mjs
node tools/image-grant/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/image-grant/probe.mjs@' "$stage")" "$stage" "$work" "$package"
node tools/image-grant/verify.mjs "$out" issue
