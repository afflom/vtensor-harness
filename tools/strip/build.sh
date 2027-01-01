#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?reconstructed browser arithmetic tree}"
image=esm/wasm/wllama.wasm
digest=$(node -p "require('$repo/prism/joins/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$digest" "$image" | sha256sum -c -
test ! -e strip.json
grep -Fq "$PWD/libprism_activations.a" build/CMakeFiles/wllama.dir/linkLibs.rsp
cp "$image" incumbent.wasm
node "$repo/tools/strip/lower.mjs" activations/src > strip.json
export CARGO_NET_OFFLINE=true
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
sha256sum incumbent.wasm "$image"
