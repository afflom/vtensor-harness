#!/usr/bin/env bash
# Reuse the RC 11 link recipe on a disposable build tree.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "${1:?rebuilt RC 11 browser tree}"
control=$(node -p "require('$repo/prism/lanes/browser.json').wasmSha256")
printf '%s  %s\n' "$control" esm/wasm/wllama.wasm | sha256sum -c -
grep -Fq "$PWD/libprism_activations.a" build/CMakeFiles/wllama.dir/linkLibs.rsp
cp esm/wasm/wllama.wasm control.wasm
node "$repo/native/subwords/lower.mjs" "$PWD/activations/src" subwords.json lanes.json
source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
link_module
