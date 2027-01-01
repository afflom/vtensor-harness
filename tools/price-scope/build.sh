#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
recipe=tools/pareto/build.sh
work=$(realpath "${2:?qualification directory}")
# Reuse the two translation-unit binding and activation relink recipes.
bash -c "$(
  sed -e 's@tools/pareto/lower.mjs@tools/price-scope/lower.mjs@;s/> pareto.json/> scope.json/;s@prism/joins/lifecycle@prism/settle/lifecycle@' \
    -e '/^(cd build &&/,$d' "$recipe"
  sed -n '/^export CARGO_NET_OFFLINE/,$p' tools/quotient/build.sh
)" "$recipe" "$1" "$work/wasm"
cp "$work/wasm/scope.json" "$work/results/scope.json"
