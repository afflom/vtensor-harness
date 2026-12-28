#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(realpath "${1:?dedicated build folder}")
source_tree=$(realpath "${VTENSOR_SRC:?vTensor checkout}")
revision=$(node -p "require('./prism/harness-model.json').facets.desiredState.runtime.native.vTensor")
mkdir -p "$work/src"
cp pages/activations/Cargo.lock "$work/"
sed 's/"staticlib"/"cdylib"/' pages/activations/Cargo.toml > "$work/Cargo.toml"
cp prism/products/{rows.rs,grid.bin,consequence.rs} "$work/src/"
cp prism/products/encoded-graph.rs "$work/src/lib.rs"
git -C "$source_tree" archive "$revision" generated/typed/packages/rust-core/vtensor_vector_swiglu | tar -C "$work" --strip-components=4 -x
git -C "$source_tree" show "$revision:rust-toolchain.toml" > "$work/rust-toolchain.toml"
profile="--check-cfg=cfg(prism_direct)"
case "${2:-reference}" in
  reference) node tools/derive-packing.mjs "$work/src" wire; name=encoded-graph ;;
  ranked|ranked-grouped)
    node tools/derive-packing.mjs "$work/src" packet
    variant=direct
    if [[ $2 == ranked-grouped ]];then variant=grouped;fi
    bash tools/prepare-contractions.sh "$work/src" "$variant"
    dir="$work/src/ranked"
    mkdir -p "$dir"
    cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} "$dir/"
    cp tools/browser-ranks.rs "$dir/ranks.rs"
    cp prism/products/rank-projection.rs "$dir/mod.rs"
    printf '\npub mod packed;\n' >>"$dir/disclosed.rs"
    printf '\nmod ranked;\n' >>"$work/src/lib.rs"
    profile="$profile --cfg prism_direct"
    name="$2-graph" ;;
  direct|factored|compiled|oriented|grouped)
    variant=$2
    if [[ $2 == compiled || $2 == oriented || $2 == grouped ]]; then
      node tools/derive-packing.mjs "$work/src" packet
      if [[ $2 == compiled ]];then variant=direct;fi
    else
      node tools/derive-packing.mjs "$work/src" wire
    fi
    bash tools/prepare-contractions.sh "$work/src" "$variant"
    profile="$profile --cfg prism_direct"
    name="$2-graph" ;;
  *) echo "Unknown packet program" >&2; exit 1 ;;
esac
(cd "$work";RUSTFLAGS="$profile "'-Ctarget-feature=+simd128 -Clink-arg=--export=__heap_base -Cstrip=symbols' cargo build --release --locked --target wasm32-unknown-unknown)
cp "$work/target/wasm32-unknown-unknown/release/prism_activations.wasm" "$work/$name.wasm"
