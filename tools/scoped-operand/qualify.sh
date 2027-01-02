#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
package=$(realpath "${2:?model directory}")
work=$(realpath "${3:?empty qualification directory}")
out=$work/results
node tools/scoped-operand/admit.mjs
stage=tools/affine-dot/qualify.sh
grep -Fxq 'bash tools/affine-dot/build.sh "$work"' "$stage"
bash -c "$(sed '/^bash tools\/affine-dot\/build.sh /,$d' "$stage")" "$stage" "$source" "$work"
bash tools/scoped-operand/build.sh "$work" "$package"
node tools/scoped-operand/linked.mjs "$work/candidate/esm/wasm/wllama.wasm" > "$out/linked.json"
node tools/image/check.mjs "$package" > "$out/grant.json"
node tools/scoped-operand/oracle.mjs >"$out/oracle.json"
node tools/scoped-operand/verify.mjs "$out" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/coefficient-grant/probe.mjs@' "$stage")" "$stage" "$work" "$package"
node tools/scoped-operand/verify.mjs "$out" issue
