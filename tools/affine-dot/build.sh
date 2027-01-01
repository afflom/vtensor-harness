#!/usr/bin/env bash
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"
work=$(realpath "${1:?reproduced browser tree}")
root=$work/wasm
image=esm/wasm/wllama.wasm
cmp "$work/control/$image" "$root/$image"
node tools/affine-dot/lower.mjs "$root" "$work/results" > "$work/results/affine-dot.json"
(
  cd "$root"
  export CARGO_NET_OFFLINE=true
  source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh" | sed 's/cargo build /cargo rustc /; /cargo rustc /s/$/ -- -Ctarget-feature=+relaxed-simd/')
  link_module
)
cp -a "$work/control" "$work/candidate"
cp "$root/$image" "$work/candidate/$image"
cp "$root/projection.json" "$work/results/projection.json"
sha256sum "$work/control/$image" "$work/candidate/$image"
