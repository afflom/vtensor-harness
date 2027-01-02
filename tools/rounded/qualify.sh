#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "$1")
package=$(realpath "$2")
work=$(realpath "$3")
out="$work/results"
stage=tools/affine-dot/qualify.sh
grep -Fxq 'bash tools/affine-dot/build.sh "$work"' "$stage"
bash -c "$(sed '/^bash tools\/affine-dot\/build.sh /,$d' "$stage")" "$stage" "$source" "$work"
bash tools/rounded/build.sh "$work"
node tools/rounded/oracle.mjs > "$out/oracle.json"
node tools/image/check-bundle.mjs "$package/.." > "$out/delivery.json"
node tools/rounded/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/coefficient-grant/probe.mjs@' "$stage")" "$stage" "$work" "$package"
node tools/rounded/verify.mjs "$out" issue
