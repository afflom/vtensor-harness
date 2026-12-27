#!/usr/bin/env bash
# Apply to an isolated tree after tools/build-browser-fold.sh.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "${1:?disposable browser build}"
cmp activations/src/ops.rs "$repo/prism/products/ops.rs"
patch --batch --fuzz=0 -p1 < "$repo/tools/browser-factors.patch"
cp "$repo/prism/products/radix.rs" activations/src/
(
    cd activations
    export RUSTFLAGS='-Ctarget-feature=+atomics,+bulk-memory,+simd128,+mutable-globals'
    cargo build --locked --release --target wasm32-unknown-unknown
    cp target/wasm32-unknown-unknown/release/libprism_activations.a ../
)
cmake --build build --target wllama --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-$(nproc)}"
node scripts/pack_wasm.js build/wllama.wasm esm/wasm/wllama.wasm
