#!/usr/bin/env bash
# One isolated directory. Refuse to replace any existing experiment.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$(realpath -m "${1:?new workspace}")
released=$(realpath "${2:?released prism binary}")
web=$(realpath "${3:?disposable rebuilt RC 11 browser tree}")
rebuilt=$(realpath "${4:?independently rebuilt RC 11 libvtensor_backend.so}")
dest=$(realpath -m "${5:?new evidence directory}")
test ! -e "$dest"
mkdir "$root"
ln -s "$web" "$root/web"
ln -s "$rebuilt" "$root/control.so"
node tools/lanes/materialize.mjs "$root/base"
node tools/demand/stage.mjs "$root/base" "$released" prism/lanes
node --input-type=module - "$root" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import {readObjects} from './node_modules/prism-code/src/uorc.mjs';
import {runtimeAsset} from './tools/stream/host.mjs';
import release from './prism/lanes/result.json' with {type:'json'};
const root=process.argv[2];
const [manifest,...objects]=readObjects(runtimeAsset(readFileSync(root+'/base/.local/prism'),release.build).runtime);
const {entries}=JSON.parse(Buffer.from(manifest));
const pos=entries.findIndex(e=>e.path==='lib/libvtensor_backend.so');
writeFileSync(root+'/rc11.so',objects[pos],{flag:'wx'});
JS
bash tools/join/ranks.sh > "$root/ranks.log"
bash tools/join/build.sh "$root/native" "$released"
bash tools/join/browser.sh "$web"
for entry in base:isolated new:isolated new:overlap base:overlap; do
  name=${entry%:*}
  first=${entry#*:}
  tree=base
  if [[ $name == new ]]; then tree=native; fi
  last=overlap
  if [[ $first == overlap ]]; then last=isolated; fi
  bash tools/join/pair.sh "$root/$tree" "$first" "$last" > "$root/$name-$first.json"
done
(cd "$root/native" && node tools/continuity/probe.mjs > "$root/restart.json")
node tools/equations/browser.mjs "$web" "$root/test-browser.json"
original=$web/original.wasm
candidate=$web/esm/wasm/wllama.wasm
node tools/join/trial.mjs "$web" "$original" "$candidate" "$candidate" "$original" > "$root/browser-trials.jsonl"
node tools/join/trial.mjs "$web" > "$root/session.json"
node tools/join/collect.mjs "$root" "$dest"
node tools/join/verify.mjs "$dest" issue
