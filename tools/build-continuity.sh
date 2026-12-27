#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=${1:?provide the disposable build directory}
mkdir -p "$d"
cp prism/products/{ordered.rs,continuity.rs,disclosed.rs,rows.rs,symbols.rs,consequence.rs,grid.bin} "$d/"
cp tools/{measure-continuity.rs,leaf-x86.rs} "$d/"
patch --batch --fuzz=0 -d "$d" -p1 < tools/packed.patch
cp native/packed.rs "$d/"
cp prism/products/packed.rs "$d/dictionary.rs"
cp tools/packed-simd.rs "$d/simd.rs"
printf '\n#[path="dictionary.rs"] pub mod packed;\n#[cfg(target_arch="wasm32")] pub mod simd;\n' >> "$d/disclosed.rs"
sed 's/measure-consequences.rs/measure-continuity.rs/' tools/measure-simd.rs > "$d/guest.rs"
printf '#![no_std]\n#![allow(dead_code,unused_attributes)]\n#[path="disclosed.rs"] mod product;\npub mod ordered;\npub mod continuity;\n' > "$d/provider.rs"
targets=$(node -p "require('./prism/harness-model.json').facets.desiredState.execution.rowProgram.targets.join(' ')")
for target in $targets; do
  case "$target" in
    x86_64-*) rustc --edition 2021 -O "$d/measure-continuity.rs" --target "$target" -o "$d/run" ;;
    wasm32-*) rustc --edition 2021 -O "$d/guest.rs" --target "$target" -Ctarget-feature=+simd128 --crate-type=cdylib -o "$d/run.wasm" ;;
    *) rustc --edition 2021 -O "$d/provider.rs" --target "$target" --crate-type=rlib -o "$d/$target.rlib" ;;
  esac
done
