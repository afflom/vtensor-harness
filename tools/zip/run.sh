#!/usr/bin/env bash
# One linked realization, with the release's exact row, scale and browser trials.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?qualification directory}")
out="$work/results"
case "${2:?expected build, measure or confirm}" in
  build)
    base=tools/grid-sign/build.sh
    grep -q '^node tools/grid-sign/lower.mjs ' "$base"
    bash -c "$(sed 's@tools/grid-sign/lower.mjs@tools/zip/lower.mjs@;s@grid-sign.json@zip.json@' "$base")" "$base" "$work"
    ;;
  measure)
    base=tools/grid-sign/measure.sh
    bash -c "$(sed '/^node tools\/grid-sign\/image.mjs /d' "$base")" "$base" "$work"
    node tools/zip/verify.mjs "$out" prepare
    ;;
  confirm)
    node tools/zip/verify.mjs "$out" admit
    source <(sed -n '/^mkdir /,$p' tools/grid-index/confirm.sh|sed 's@tools/grid-index/trial.mjs@tools/residual/bind.mjs@')
    # Only the diagnostic image contains visit counters. Keep it outside both clocks.
    ln "$work/control/esm/wasm/wllama.wasm" "$work/wasm/reproduced.wasm"
    bash tools/residual/diagnose.sh "${3:?prepared Wllama source}" "$work"
    node tools/zip/verify.mjs "$out" compare
    ;;
  *) exit 1 ;;
esac
