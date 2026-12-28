#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(realpath "${1:?dedicated build folder}")
source_tree=$(realpath "${VTENSOR_SRC:?vTensor checkout}")
revision=$(node -p "require('./prism/harness-model.json').facets.desiredState.runtime.native.vTensor")
mkdir -p "$work/src"
cp pages/activations/Cargo.lock "$work/"
sed 's/"staticlib"/"cdylib"/' pages/activations/Cargo.toml > "$work/Cargo.toml"
bash tools/prepare-recurrence.sh "$work/src"
cp prism/products/activation-graph.rs "$work/src/lib.rs"
case "${2:-nonlinear}" in
  nonlinear) name=nonlinear; flags='' ;;
  equations|planes)
    patch --batch --fuzz=0 -d "$work/src" -p1 <prism/equations.patch
    name=$2
    if [[ "$name" = planes ]];then
      patch --batch --fuzz=0 -d "$work/src" -p1 <prism/phases.patch
    fi
    flags='--cfg prism_equations'
    node tools/derive-row-functions.mjs "$work/src/equations.rs"
    printf '\n#[path="equations.rs"]\npub mod equations;\n' >>"$work/src/ops.rs"
    ;;
  *) echo 'Unknown realization' >&2; exit 1 ;;
esac
cp prism/products/nonlinear.rs "$work/src/"
if [[ "$name" = planes ]];then cat prism/products/phases.rs >>"$work/src/nonlinear.rs";fi
git -C "$source_tree" archive "$revision" generated/typed/packages/rust-core/vtensor_vector_swiglu | tar -C "$work" --strip-components=4 -x
git -C "$source_tree" show "$revision:rust-toolchain.toml" > "$work/rust-toolchain.toml"
git -C "$source_tree" show "$revision:crates/conformance/src/runner.rs" > "$work/runner.rs"
node native/resolve-vector.mjs "$work/runner.rs" "$work/vtensor_vector_swiglu/src/lib.rs" > "$work/src/vector.rs"
(cd "$work";RUSTFLAGS="$flags "'--check-cfg=cfg(prism_equations) --cfg prism_nonlinear --check-cfg=cfg(prism_nonlinear) -Ctarget-feature=+simd128 -Clink-arg=--export=__heap_base -Cstrip=symbols' cargo build --release --locked --target wasm32-unknown-unknown)
cp "$work/target/wasm32-unknown-unknown/release/prism_activations.wasm" "$work/$name.wasm"
