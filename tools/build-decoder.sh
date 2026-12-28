#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rustc --edition=2024 -C target-feature=+simd128 --target wasm32-unknown-unknown \
  --crate-type cdylib -C link-arg=--export=__heap_base -C strip=symbols -O prism/products/decoder.rs -o "${1:?decoder WASM destination}"
