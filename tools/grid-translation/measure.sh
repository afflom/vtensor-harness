#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
PRISM_TEST_VOLUME=$(realpath "$2")
export PRISM_TEST_VOLUME
out="$work/results"
image=esm/wasm/wllama.wasm
# Collect the same literal and feature evidence as the parent.
stage=tools/affine-dot/measure.sh
grep -q '^source .*rows.mjs' "$stage"
bash -c "$(sed '/^source .*rows.mjs/,$d' "$stage")" "$stage" "$work"
# Require the same input binding in all three numerical observations.
oracle=tools/grid-translation/volume.mjs
for kind in rows scales shared; do
  case "$kind" in
    rows) command=(tools/column-domain/rows.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" "$out/emission.json") ;;
    scales) command=(tools/linear-use/scales.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image") ;;
    shared) command=(tools/residual/scales.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image") ;;
  esac
  node --import "./$oracle" --experimental-wasm-jspi --js-float16array "${command[@]}" >"$out/$kind.json"
done
bash tools/strip/inspect.sh "$work/control/$image" "$work/candidate/$image" >"$out/instructions.json"
bash tools/linear-use/inspect.sh "$work"
node tools/grid-translation/verify.mjs "$out" numerical
