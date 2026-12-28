#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} tools/check-rank-rows.rs "$d/"
cp tools/browser-ranks.rs "$d/ranks.rs"
printf '\npub mod packed;\n' >> "$d/disclosed.rs"
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -C target-feature=+simd128 -O "$d/check-rank-rows.rs" -o "$d/check.wasm"
node --input-type=module - "$d/check.wasm" <<'JS'
import {readFileSync} from 'node:fs';
const {instance}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
console.log(instance.exports.check());
JS
