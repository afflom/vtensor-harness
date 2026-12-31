#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dest=$(realpath "${1:?temporary directory}")
node tools/frontier/lower.mjs "$dest"
cp tools/frontier/driver.rs "$dest/"
build(){
  local dir=$dest/$1
  shift
  mkdir "$dir"
  local flags=(--edition=2021 -O -Cpanic=abort -L "$dir" "$@")
  rustc "${flags[@]}" --crate-type=rlib prism/products/disclosed.rs -o "$dir/libdisclosed.rlib"
  flags+=(--extern "disclosed=$dir/libdisclosed.rlib")
  rustc "${flags[@]}" --crate-type=rlib "$dest/physical.rs" -o "$dir/libphysical.rlib"
  flags+=(--extern "physical=$dir/libphysical.rlib")
  if [[ $dir == "$dest/browser" ]]; then
    rustc "${flags[@]}" --crate-type=cdylib "$dest/driver.rs" -o "$dir/driver.wasm"
  else
    rustc "${flags[@]}" "$dest/driver.rs" -o "$dir/driver"
  fi
}
build linux -Ctarget-cpu=native
build browser --target wasm32-unknown-unknown -Ctarget-feature=+simd128
