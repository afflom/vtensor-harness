#!/usr/bin/env bash
# The two schedules and their selected composition share one ABI and
# release ancestor. Reuse only the link inputs unaffected by placement.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
package=$(realpath "$2")
out="$work/results"
image=esm/wasm/wllama.wasm
repo=$PWD
compile(){
  local name=$1 order=$2
  cp "$work/initial/"{lib,rows}.rs "$work/wasm/activations/src/"
  node tools/coefficient-grant/lower.mjs "$work/wasm" "$order" > "$out/${name}program.json"
  (
    cd "$work/wasm"
    export CARGO_NET_OFFLINE=true
    source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh")
    link_module
  )
  cp "$work/wasm/$image" "$work/candidate/$image"
  node --experimental-wasm-jspi --js-float16array tools/coefficient-grant/rows.mjs "$work" "$package" > "$out/${name}rows.json"
}
if [[ ! -d "$work/initial" ]]; then
  cmp "$work/control/$image" "$work/wasm/$image"
  cmp prism/linear-use/projection.json "$work/wasm/projection.json"
  mkdir "$work/initial"
  cp "$work/wasm/activations/src/"{lib,rows}.rs "$work/initial/"
  cp -a "$work/control" "$work/candidate"
  for order in group block; do
    compile "$order-" "\"$order\""
    cp "$work/candidate/$image" "$work/$order.wasm"
  done
fi
node tools/coefficient-grant/schedule.mjs "$out" > "$out/schedule.json"
order=$(jq -c .order "$out/schedule.json")
if jq -e '.order|type=="string"' "$out/schedule.json" >/dev/null; then
  chosen=$(jq -r .order "$out/schedule.json")
  cp "$work/$chosen.wasm" "$work/candidate/$image"
  for part in rows program; do cp "$out/$chosen-$part.json" "$out/$part.json"; done
else
  compile "" "$order"
fi
node tools/coefficient-grant/oracle.mjs "$order" > "$out/oracle.json"
