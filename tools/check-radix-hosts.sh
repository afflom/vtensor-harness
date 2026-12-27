#!/usr/bin/env bash
# Start from the admitted libraries produced by node tools/check-portable.mjs.
# Stage the operations module as in the private worker, replacing the native
# SIMD reduction before cross compilation. Keep the sealed libraries intact.
set -euo pipefail
cd "$(dirname "$0")/.."
out=.local/radix/portable
mkdir -p "$out"
cp prism/products/{lib,rows,consequence,radix,exponential,provider,cells,lifecycle}.rs prism/products/grid.bin "$out/"
sed -n '/^--- .*ops.rs/,$p' native/projection.patch |
  patch --quiet --batch --fuzz=0 -o "$out/projected.rs" prism/products/ops.rs
sed '/^--- a\/runner.rs/,$d' tools/radix.patch |
  patch --quiet --batch --fuzz=0 -o "$out/ops.rs" "$out/projected.rs"
cp tools/check-operations.rs "$out/"
patch --quiet --batch --fuzz=0 -p1 -d "$out" < tools/radix-hosts.patch
mapfile -t targets < <(node -p 'require("./prism/harness-model.json").facets.desiredState.execution.rowProgram.targets.join("\n")')
for target in "${targets[@]}"; do
  features=()
  if [[ "$target" == wasm32-* ]]; then
    wasm="$target"
    features=(-Ctarget-feature=+simd128)
  fi
  rustc --edition 2021 -O --target "$target" "${features[@]}" --crate-name prism_products --crate-type rlib \
    "$out/lib.rs" -o "$out/libprism_products-$target.rlib"
  cp ".local/products/libdisclosed-$target.rlib" ".local/products/libcheck_admission-$target.rlib" "$out/"
done
sed -e "s@'.local/products'@'$out'@" -e "s@'tools/check-operations.rs'@'$out/check-operations.rs'@" \
  tools/check-arm.py > "$out/check-arm.py"
python3 "$out/check-arm.py"
"$out/check-operations" > "$out/words.bin"
.local/products/check-operations | cmp - "$out/words.bin"
rustc --edition 2021 -O --crate-type cdylib --target "$wasm" -Ctarget-feature=+simd128 \
  --extern "disclosed=$out/libdisclosed-$wasm.rlib" --extern "check_admission=$out/libcheck_admission-$wasm.rlib" \
  --extern "prism_products=$out/libprism_products-$wasm.rlib" "$out/check-operations.rs" -o "$out/ops.wasm"
node --input-type=module - "$out" <<'JS'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file=name=>readFileSync(process.argv[2]+'/'+name);
const {instance:{exports:{memory,evaluate_rows}}}=await WebAssembly.instantiate(file('ops.wasm'));
const words=file('words.bin');
const size=Uint32Array.BYTES_PER_ELEMENT;
const input=size*words.readUInt32LE(0),output=size*words.readUInt32LE(size);
const data=words.subarray(2*size);
assert.equal(data.length,input+output);
const start=memory.buffer.byteLength;
memory.grow(Math.ceil(data.length/(2**16))); // WebAssembly pages
const buf=Buffer.from(memory.buffer,start,input+output);
buf.set(data.subarray(0,input));
assert.equal(evaluate_rows(start,start+input),1);
assert.deepEqual(buf,data);
console.log('Wasm SIMD128 matched all',output/size,'reference words');
JS
