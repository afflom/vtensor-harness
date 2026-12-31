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
deps=target/release/deps
rustc -O -Cpanic=abort -Ctarget-cpu=native --extern "prism_products=$(echo "$deps"/libprism_products-*.rlib)" --edition 2021 -L "dependency=$deps" --extern "libm=$(echo "$deps"/liblibm-*.rlib)" --extern "half=$(echo "$deps"/libhalf-*.rlib)" --extern "blake3=$(echo "$deps"/libblake3-*.rlib)" tests/context.rs -o "$tmp/context"
"$tmp/context" >"$directory/context.log"
if "$tmp/context" mismatch >"$directory/mismatch.log" 2>&1;then exit 1;fi
grep -q 'context identity mismatch' "$directory/mismatch.log"
cat "$directory/context.log"
