#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
ulimit -c 0
directory=${1:-checks}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export PRISM_EXTENT="$tmp/extent.rs"
sed -n '/^pub fn observation_extent(/,/^}/p' .local/system/frontier.rs >"$PRISM_EXTENT"
export CORRELATION="$tmp/correlation.rs"
node tests/correlation.mjs >"$CORRELATION"
# Resolve the exact dependency graph through Cargo. An existing target
# directory can contain multiple builds with incompatible target features.
python3 tests/native_libraries.py prism_products libm half blake3 >"$tmp/link.args"
context="$tmp/context"
rustc -O -Cpanic=abort -Ctarget-cpu=native --edition 2021 "@$tmp/link.args" tests/context.rs -o "$context"
"$context" >"$directory/context.log"
if "$context" mismatch >"$directory/mismatch.log" 2>&1;then exit 1;fi
grep -q 'context identity mismatch' "$directory/mismatch.log"
cat "$directory/context.log"
