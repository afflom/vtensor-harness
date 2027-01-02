#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?rebuilt control tree}")
package=$(realpath "${2:?model directory}")
repo=$PWD
out=$work/results
image=esm/wasm/wllama.wasm
cmp "$work/control/$image" "$work/wasm/$image"
cmp prism/linear-use/projection.json "$work/wasm/projection.json"
test ! -e "$work/candidate"
node tools/scoped-operand/lower.mjs "$work/wasm" >"$out/program.json"
(
  cd "$work/wasm"
  export CARGO_NET_OFFLINE=true
  source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
  link_module
)
cp -a "$work/control" "$work/candidate"
cp "$work/wasm/$image" "$work/candidate/$image"
hash=$(sha256sum "$work/candidate/$image" | cut -d' ' -f1)
echo "$hash"
node --input-type=module - "$hash" <<'JS'
import {distinct} from './tools/scoped-operand/history.mjs';
distinct(process.argv[2]);
JS
node --experimental-wasm-jspi --js-float16array tools/coefficient-grant/rows.mjs "$work" "$package" >"$out/rows.json"
