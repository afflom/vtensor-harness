#!/usr/bin/env bash
# Continue the previous release build only after the complete module and
# worker are identified. Keep the original control for paired execution.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
(cd "$repo" && node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {patchSet} from './tools/release-contract.mjs';
import parent from './prism/harness-model.json' with {type:'json'};
assert.equal(patchSet(),parent.facets.desiredState.runtime.patchKappa);
JS
)
cd "${1:?prepared RC 11 browser tree}"
control=$(node -p "require('$repo/prism/lanes/browser.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
cmp "$repo/tools/browser-ranks.rs" activations/src/ranks.rs
cp esm/wasm/wllama.wasm original.wasm
web=$PWD
(
  cd "$repo"
  rustc --edition 2021 native/join/groups.rs -o "$web/groups"
  node native/join/lower.mjs browser "$web/activations/src" "$("$web/groups")" "$web/lanes.json" "$web/join.json"
)
(
  cd activations
  export RUSTFLAGS='-Ctarget-feature=+atomics,+bulk-memory,+simd128,+mutable-globals'
  cargo build --locked --release --target wasm32-unknown-unknown
  cp target/wasm32-unknown-unknown/release/libprism_activations.a ../
)
(cd build && bash CMakeFiles/wllama.dir/link.txt)
node scripts/pack_wasm.js build/wllama.wasm esm/wasm/wllama.wasm
