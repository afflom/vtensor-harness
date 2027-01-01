#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?qualification directory}")
unit="$work/wasm/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.cpp"
test -f "$unit" && test ! -L "$unit"
test ! -e "$work/wasm/qualified.cpp"
mv "$unit" "$work/wasm/qualified.cpp"
# Only the C++ unit is different. The first link now owns that object.
script=tools/grid-index/diagnose.sh
bash -c "$(sed -e 's@tools/grid-index/@tools/price-scope/@g' \
  -e '/^bash -c /s/sed /sed -e "s@  test -L @  test ! -L @" /' "$script")" "$script" "$@"
