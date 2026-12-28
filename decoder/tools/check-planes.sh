#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf -- "$out"' EXIT
node --input-type=module - <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {lowerPlanes} from './tools/derive-planes.mjs';
const {js,rust}=lowerPlanes();
assert.equal(readFileSync('src/prism/plane-kernel.mjs','utf8'),js);
assert.equal(readFileSync('prism/products/planes.rs','utf8'),rust);
NODE
for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
  rustc --edition=2021 --crate-type rlib --target "$target" -O prism/products/planes.rs -o "$out/$target.rlib"
done
rustc --edition=2021 --crate-type rlib --crate-name planes -O prism/products/planes.rs -o "$out/libplanes.rlib"
rustc --edition=2021 --extern "planes=$out/libplanes.rlib" -O tools/plane-check.rs -o "$out/compare"
node tools/plane-inputs.mjs "$out"
"$out/compare" "$out"
