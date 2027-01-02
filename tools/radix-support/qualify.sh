#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
package=$(realpath "${2:?verified model folder}")
work=$(realpath "${3:?empty scratch}")
node tools/radix-support/admit.mjs
stage=tools/affine-dot/qualify.sh
grep -Fxq 'bash tools/affine-dot/build.sh "$work"' "$stage"
bash -c "$(sed '/^bash tools\/affine-dot\/build.sh /,$d' "$stage")" "$stage" "$source" "$work"
bash tools/radix-support/build.sh "$work"
node tools/radix-support/mixed.mjs "$work/oracle" > "$work/results/mixed.json"
node tools/image/check.mjs "$package" > "$work/results/grant.json"
node tools/radix-support/verify.mjs "$work/results" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/coefficient-grant/probe.mjs@' "$stage")" "$stage" "$work" "$package"
node tools/radix-support/verify.mjs "$work/results" issue
