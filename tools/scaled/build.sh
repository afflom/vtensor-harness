#!/usr/bin/env bash
# Relink the same authenticated control. Change only the compact realization.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?reconstructed interleave tree}"
image=esm/wasm/wllama.wasm
digest=$(node -p "require('$repo/prism/joins/lifecycle.json').wasmSha256")
printf '%s  %s\n' "$digest" "$image" | sha256sum -c -
cp "$image" incumbent.wasm
node "$repo/tools/scaled/lower.mjs" activations/src > scaled.json
export CARGO_NET_OFFLINE=true
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
sha256sum incumbent.wasm "$image"
