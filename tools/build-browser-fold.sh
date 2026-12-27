#!/usr/bin/env bash
# Apply to an isolated, previously built Pages tree with pages/route.patch.
# The new interpreter lowering and signed IQ3 bank share native source inputs.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "${1:?disposable browser build}"
cmp activations/src/lib.rs "$repo/pages/activations/src/lib.rs"
cmp activations/src/rows.rs "$repo/prism/products/rows.rs"
cmp activations/src/ops.rs "$repo/prism/products/ops.rs"
patch --batch --fuzz=0 -p1 < "$repo/tools/browser-fold.patch"
(
    cd activations
    cp "$repo/prism/products/"{disclosed,symbols,packed}.rs src/
    cp "$repo/tools/packed-simd.rs" src/simd.rs
    printf '\n#[path="packed.rs"] pub mod packed;\n#[path="simd.rs"] pub mod simd;\n' >> src/disclosed.rs
    node "$repo/native/resolve-vector.mjs" runner.rs vtensor_vector_swiglu/src/lib.rs > src/vector.rs
    export RUSTFLAGS='-Ctarget-feature=+atomics,+bulk-memory,+simd128,+mutable-globals'
    cargo build --locked --release --target wasm32-unknown-unknown
    cp target/wasm32-unknown-unknown/release/libprism_activations.a ../
)
cmake --build build --target wllama --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-$(nproc)}"
node scripts/pack_wasm.js build/wllama.wasm esm/wasm/wllama.wasm
