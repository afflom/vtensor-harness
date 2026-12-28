#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
variant=${PRISM_COMPARISON:-oriented}
case "$variant" in oriented|grouped) ;; *) echo 'Unknown projection candidate' >&2;exit 1;; esac
root=$PWD
build=$(realpath "${1:?prepared wllama build}")
weights=$(realpath "${2:?decoder operands}")
plugin=$(realpath "${3:?native decoder reference}")
trace=$(realpath "${4:?native trunk trace}")
work=$(realpath "${5:?empty private output directory}")
test -d "$work" && test -z "$(ls -A "$work")"
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
mkdir "$work"/{dist,layers,graph}
ln -s "$root/tools" "$work/tools"
ln -s "$plugin" "$work/plugin"
cp "dist/$variant-graph.wasm" "$work/dist/direct-graph.wasm"
cp dist/decoder.wasm "$work/dist/"
cp dist/planes.wasm "$work/dist/nonlinear.wasm"
node --input-type=module - "$work" "$weights" <<'NODE'
import {mkdirSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import spec from './prism/decoder-operands.json' with {type:'json'};
const [work,source]=process.argv.slice(2);
for(const name of ['qwen','muse']){
  const path=join(work,'layers',name);
  mkdirSync(path);
  for(const {role} of spec[name].weights)symlinkSync(join(source,name,role),join(path,role));
}
NODE
(cd "$work";node "$root/tools/nonlinear-trial.mjs" "$work") >"$work/layers.json"
(cd "$work";node "$root/tools/trace-prism.mjs" "$build" "$work/graph")
node tools/compare-semantic.mjs "$work/graph" "$trace" >"$work/trunk.json"
node --input-type=module - "$work" "$variant" <<'NODE'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from './node_modules/prism-code/src/blake3.mjs';
const module=kappa(readFileSync('dist/'+process.argv[3]+'-graph.wasm'));
for(const [part,key] of [['layers','guest'],['trunk','wasm']]){
  const expected=JSON.parse(readFileSync('prism/planes-'+part+'.json'));
  assert.equal(expected[key],kappa(readFileSync('dist/compiled-graph.wasm')));
  const result=JSON.parse(readFileSync(join(process.argv[2],part+'.json')));
  assert.deepEqual(result,{...expected,[key]:module});
}
NODE
if [[ $variant == oriented ]];then
  node tools/measure-orientation.mjs "$work/layers/qwen" >"$work/costs.json"
else
  node tools/measure-contractions.mjs "$weights" "$work/layers" compiled grouped >"$work/costs.json"
fi
PRISM_GROUPED_PROOF="$work/trunk.json" node tools/orientation-prompt.mjs "$build" "${6:?native prompt reference directory}" >"$work/prompt.json"
