#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} tools/check-browser-fold.rs "$d/"
cp tools/console-fold.rs "$d/simd.rs"
printf '\n#[path="packed.rs"] pub mod packed;\n#[path="simd.rs"] pub mod simd;\n' >> "$d/disclosed.rs"
cat >> "$d/check-browser-fold.rs" <<'RS'

#[link(wasm_import_module = "prism")]
extern "C" {
    fn kappa_eval(coefficients: i32, activation: i32) -> i32;
}

fn contribution(x: i32, y: i32) -> i32 {
    // The verifier instantiates the import with the sealed (i32,i32)->i32
    // guest export. Both operands are values in the complete input domain.
    unsafe { kappa_eval(x,y) }
}

#[no_mangle]
pub extern "C" fn contributions_per_block() -> usize { rows::simd::CONTRIBUTIONS }
RS
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -O "$d/check-browser-fold.rs" -o "$d/check.wasm"
node --input-type=module - "$d/check.wasm" <<'JS'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import record from './prism/computation.json' with {type:'json'};
import {bindLifecycle} from './src/prism/execution.mjs';
const {guest,modelKappa}=bindLifecycle(record);
const {instance}=await WebAssembly.instantiate(readFileSync(process.argv[2]),{prism:guest});
const blocks=instance.exports.check();
assert.equal(blocks,2 * (2**(8*Uint8Array.BYTES_PER_ELEMENT))**2);
console.log(JSON.stringify({modelKappa,blocks,orderedPrefixChecks:blocks,contributions:blocks*instance.exports.contributions_per_block()}));
JS
