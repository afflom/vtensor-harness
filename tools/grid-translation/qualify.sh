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
bash tools/grid-translation/build.sh "$work" "$package"
node tools/grid-translation/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/grid-translation/probe.mjs@' "$stage")" "$stage" "$work" "$package"
node tools/grid-translation/verify.mjs "$out" issue
