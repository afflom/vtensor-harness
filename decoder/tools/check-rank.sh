#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(realpath "${1:?private comparison directory}")
for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
  rustc --edition=2021 --crate-name rank --crate-type rlib --target "$target" -O prism/products/rank.rs -o "$out/lib$target.rlib"
done
rustc --edition=2021 --crate-type rlib --crate-name rank -O prism/products/rank.rs -o "$out/librank.rlib"
rustc --edition=2021 --extern "rank=$out/librank.rlib" -O tools/rank-check.rs -o "$out/rank-check"
rustc --edition=2021 --crate-type cdylib --target wasm32-unknown-unknown -C panic=abort -C strip=symbols \
  -C link-arg=--export=__heap_base -O --extern "rank=$out/libwasm32-unknown-unknown.rlib" tools/rank-check.rs -o "$out/check.wasm"
