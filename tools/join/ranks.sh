#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cp tools/browser-ranks.rs "$dir/ranks.rs"
rustc --edition 2021 native/join/groups.rs -o "$dir/groups"
node --input-type=module - "$dir/lanes.json" <<'JS'
import {writeRecord} from './tools/qualify-flows.mjs';
import previous from './prism/lanes/numerical.json' with {type:'json'};
writeRecord(process.argv[2],previous.browser);
JS
node native/join/lower.mjs browser "$dir" "$("$dir/groups")" "$dir/lanes.json" "$dir/proof.json"
cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} tools/check-rank-rows.rs "$dir/"
printf '\npub mod packed;\n' >> "$dir/disclosed.rs"
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib -C target-feature=+simd128 -O "$dir/check-rank-rows.rs" -o "$dir/check.wasm"
node --input-type=module - "$dir/check.wasm" <<'JS'
import {readFileSync} from 'node:fs';
const {instance}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
console.log(instance.exports.check());
JS
