#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} tools/check-browser-fold.rs "$d/"
cp tools/packed-simd.rs "$d/simd.rs"
printf '\n#[path="packed.rs"] pub mod packed;\n#[path="simd.rs"] pub mod simd;\n' >> "$d/disclosed.rs"
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -C target-feature=+simd128 -O "$d/check-browser-fold.rs" -o "$d/check.wasm"
node --input-type=module - "$d/check.wasm" <<'JS'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {instance}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
const blocks=instance.exports.check();
assert.equal(blocks,2 * (2**(8*Uint8Array.BYTES_PER_ELEMENT))**2);
console.log(JSON.stringify({blocks,orderedPrefixChecks:blocks}));
JS
