#!/usr/bin/env bash
# Apply only to the isolated browser tree built by tools/factors/browser.sh.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?prepared browser arithmetic tree}"
image=esm/wasm/wllama.wasm
digest=$(node -p "require('$repo/prism/pins/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$digest" "$image" | sha256sum -c -
test ! -e coordinates.json
grep -Fq "$PWD/libprism_activations.a" build/CMakeFiles/wllama.dir/linkLibs.rsp
cp "$image" original.wasm
node "$repo/tools/interleave/lower.mjs" activations/src > coordinates.json
export CARGO_NET_OFFLINE=true
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
sha256sum original.wasm "$image"
