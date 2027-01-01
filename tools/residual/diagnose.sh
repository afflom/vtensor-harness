#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=tools/linear-use/diagnose.sh
bash -c "$(sed -e 's#tools/linear-use/meter.mjs#tools/residual/meter.mjs#' -e 's@^cmp "$root/incumbent.wasm"@cmp "$root/reproduced.wasm"@' \
  -e 's@tools/linear-use/probe.mjs@tools/residual/observe.mjs@' "$stage")" "$stage" "$@"
