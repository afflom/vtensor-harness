#!/usr/bin/env bash
# Use a disposable, fully staged Pages build with the signed-rank patch.
# Relink under the original build recipe first, so changes in the C++
# objects, glue or compiler cannot be mistaken for an equation change.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?prepared browser tree}"
cmp "$repo/tools/browser-ranks.rs" activations/src/ranks.rs
grep -Fxq 'mod ranks;' activations/src/lib.rs
grep -Fq "$PWD/libprism_activations.a" build/CMakeFiles/wllama.dir/linkLibs.rsp
link_module() {
  (
    cd activations
    export RUSTFLAGS='-Ctarget-feature=+atomics,+bulk-memory,+simd128,+mutable-globals'
    cargo build --locked --release --target wasm32-unknown-unknown
    cp target/wasm32-unknown-unknown/release/libprism_activations.a ../
  )
  (cd build && bash CMakeFiles/wllama.dir/link.txt)
  node scripts/pack_wasm.js build/wllama.wasm esm/wasm/wllama.wasm
}
link_module
control=$(node -p "require('$repo/prism/verification.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
node "$repo/native/equations/lower.mjs" "$PWD/activations/src" equations.json browser
link_module
control=$(node -p "require('$repo/prism/equations/browser.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
node --import "$repo/tools/stream/inputs.mjs" "$repo/native/stream/lower.mjs" "$PWD/activations/src" stream.json equations.json
link_module
control=$(node -p "require('$repo/prism/stream/browser.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
cp esm/wasm/wllama.wasm control.wasm
node "$repo/native/lanes/lower.mjs" "$PWD/activations/src" lanes.json stream.json
link_module
