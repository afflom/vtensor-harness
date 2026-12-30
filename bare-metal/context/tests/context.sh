#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
ulimit -c 0
deps=target/release/deps
rustc -Cpanic=abort -Ctarget-cpu=native --extern "prism_products=$(echo "$deps"/libprism_products-*.rlib)" --edition 2021 -L "dependency=$deps" --extern "libm=$(echo "$deps"/liblibm-*.rlib)" --extern "half=$(echo "$deps"/libhalf-*.rlib)" --extern "blake3=$(echo "$deps"/libblake3-*.rlib)" tests/context.rs -o target/test-context
target/test-context >checks/context.log
if target/test-context mismatch >checks/mismatch.log 2>&1;then exit 1;fi
grep -q 'context identity mismatch' checks/mismatch.log
cat checks/context.log
