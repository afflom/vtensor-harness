#!/usr/bin/env bash
set -euo pipefail
repo=$(pwd)
a=$(realpath "${1:?prepared upstream tree}")
d=$(realpath "${2:?scratch with qualified rows}")
root=$d/wasm
test ! -e "$root"
export CARGO_NET_OFFLINE=true
mkdir -p "$root/build" "$root/esm/wasm"
cp -a "$a"/{scripts,activations,package.json} "$root/"
cp -as "$a"/build/{CMakeFiles,llama.cpp} "$root/build/"
cd "$root"
f=build/CMakeFiles/wllama.dir/linkLibs.rsp
rm "$f"
sed "s|$a/libprism_activations.a|$root/libprism_activations.a|g" "$a/$f" >"$f"
sed '/^--- base\/cpp/,$d' "$repo/tools/browser-ranks.patch" |patch -N --batch --fuzz=0 -p1
cp "$repo/tools/browser-ranks.rs" activations/src/ranks.rs
cp "$d"/rows/browser/{ops,radix}.rs activations/src/
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
