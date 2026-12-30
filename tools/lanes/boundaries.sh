#!/usr/bin/env bash
set -euo pipefail
# Instrument only separate copies, never the measured implementation.
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cp -r "$1/control" "$1/source" tools/lanes/boundaries.rs "$tmp/"
cd "$tmp"
for module in control source; do
  printf '\npub fn test_span()->usize { SPAN }\n' >>"$module/radix.rs"
done
rustc --edition 2021 -O -C overflow-checks=yes boundaries.rs
./boundaries
rustc --edition 2021 -O -C overflow-checks=yes --target wasm32-unknown-unknown --crate-type cdylib -Ctarget-feature=+simd128 boundaries.rs
node --input-type=module -e "import {readFileSync} from 'node:fs'; const {instance}=await WebAssembly.instantiate(readFileSync('boundaries.wasm'));instance.exports.boundaries();"
