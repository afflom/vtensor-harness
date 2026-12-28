#!/usr/bin/env bash
# Compare freshly compiled executables before publishing a lowering record.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(realpath "${1:?dedicated build directory}")
mkdir -p "$work"
test "$work" != "$(realpath dist)"
for program in compiled grouped oriented direct factored reference; do
  name=$program
  if [[ $program == reference ]]; then name=encoded;fi
  bash tools/build-encoded-graph.sh "$work" "$program" >&2
  cmp "$work/$name-graph.wasm" "dist/$name-graph.wasm" >&2
  printf '%s matched\n' "$name" >&2
done
node tools/lowering-record.mjs "$work"
