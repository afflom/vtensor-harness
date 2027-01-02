#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
repo=$PWD
work=$(realpath "${1:?qualified browser tree}")
folder=$(realpath "${2:?model folder}")
out=$work/results
root=$work/wasm
diag=$work/observation
image=esm/wasm/wllama.wasm
test -s "$out/decision.json"
cmp "$root/$image" "$work/candidate/$image"
mkdir "$diag" "$diag/results"
node tools/occupied/meter.mjs "$work" > "$out/meter.json"
(
  cd "$root"
  export CARGO_NET_OFFLINE=true
  source <(sed -n '/^link_module() {/,/^}/p' "$repo/tools/lanes/browser.sh" | sed 's@CMakeFiles/wllama.dir/link.txt@observed.link@')
  link_module
)
cp -a "$work/control" "$diag/control"
cp -a "$work/candidate" "$diag/candidate"
cp "$root/$image" "$diag/candidate/$image"
jq --arg digest "$(sha256sum "$root/$image" | cut -d' ' -f1)" '.wasm=$digest' "$out/owner.json" > "$diag/results/owner.json"
cp "$diag/results/owner.json" "$out/diagnostic.json"
for task in prefill stream;do
  node tools/occupied/probe.mjs "$diag" candidate "$task" "$out/observed-$task.json" "$folder"
done
node tools/occupied/evidence.mjs "$out" issue
