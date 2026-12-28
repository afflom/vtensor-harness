#!/usr/bin/env bash
# Invoked in the disposable wllama tree. Both hosts use the same pinned
# vTensor instruction interpreter and the same locked Verdant definitions.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
revision=$(node -p "require('$repo/prism/harness-model.json').facets.desiredState.runtime.native.vTensor")
source_tree=$(realpath "${VTENSOR_SRC:?Set VTENSOR_SRC to a vTensor checkout}")
cp -R "$repo/pages/activations" ./activations
cp "$repo/prism/products/"{rows.rs,consequence.rs,grid.bin,ops.rs,exponential.rs,scores.rs,disclosed.rs,symbols.rs,packed.rs,radix.rs} activations/src/
patch --batch --fuzz=0 -p1 < "$repo/tools/browser-fold.patch"
patch --batch --fuzz=0 -p1 < "$repo/tools/browser-factors.patch"
patch --batch --fuzz=0 -p1 < "$repo/tools/browser-ranks.patch"
cp "$repo/tools/browser-ranks.rs" activations/src/ranks.rs
cd activations
cp "$repo/tools/packed-simd.rs" src/simd.rs
printf '\n#[path="packed.rs"] pub mod packed;\n#[path="simd.rs"] pub mod simd;\n' >> src/disclosed.rs
git -C "$source_tree" archive "$revision" generated/typed/packages/rust-core/vtensor_vector_swiglu | tar --strip-components=4 -x
git -C "$source_tree" show "$revision:crates/conformance/src/runner.rs" > runner.rs
node "$repo/native/resolve-vector.mjs" runner.rs vtensor_vector_swiglu/src/lib.rs > src/vector.rs
git -C "$source_tree" show "$revision:rust-toolchain.toml" > rust-toolchain.toml
git -C "$source_tree" show "$revision:Cargo.lock" > native.lock
# Both providers must resolve exactly the same Verdant source, not just its version.
verdant() {
  awk '/^name = "verdant-tensor"$/ { found=1 } found && /^source = / { print; exit }' "$1"
}
test -n "$(verdant Cargo.lock)"
test "$(verdant Cargo.lock)" = "$(verdant native.lock)"
cargo metadata --locked --format-version 1 --filter-platform wasm32-unknown-unknown > metadata.json
node "$repo/prism/products/exponential.mjs" metadata.json | cmp - src/exponential.rs
export RUSTFLAGS='-Ctarget-feature=+atomics,+bulk-memory,+simd128,+mutable-globals'
cargo build --locked --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/libprism_activations.a ../
