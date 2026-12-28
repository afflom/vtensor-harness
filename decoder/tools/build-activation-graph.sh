#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -O \
  -C target-feature=+simd128 -C panic=abort -C link-arg=--export=__heap_base -C strip=symbols \
  prism/products/activation-graph.rs -o "${1:?output WASM path}"
