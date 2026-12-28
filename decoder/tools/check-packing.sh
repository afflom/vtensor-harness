#!/usr/bin/env bash
# Run the same layer and trunk observers on a different physical provider.
set -euo pipefail
ulimit -c 0
cd "$(dirname "$0")/.."
root=$PWD
build=$(realpath "${1:?prepared wllama tree}")
weights=$(realpath "${2:?verified layer weights}")
plugin=$(realpath "${3:?native decoder reference}")
trace=$(realpath "${4:?native trunk observations}")
result=$(realpath "${5:?results directory}")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work"/{dist,graph,layers}
cp dist/compiled-graph.wasm "$work/dist/direct-graph.wasm"
cp dist/decoder.wasm "$work/dist/"
case "${6:-packing}" in
  packing) name=packing; guest=nonlinear ;;
  equations|planes) name=$6; guest=$6 ;;
  *) echo 'Unknown activation provider' >&2; exit 1 ;;
esac
cp "dist/$guest.wasm" "$work/dist/nonlinear.wasm"
check_record(){
  if [[ "$name" = packing ]];then cmp "prism/$name-$1.json" "$result/$name-$1.json";fi
  node --input-type=module - "$1" "$result" "$name" "$guest" <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {kappa} from './node_modules/prism-code/src/blake3.mjs';
import {comparePlanes} from './tools/compare-planes.mjs';
const [part,result,name,guest]=process.argv.slice(2);
const baseline=JSON.parse(readFileSync('prism/packing-'+part+'.json'));
const observed=JSON.parse(readFileSync(join(result,name+'-'+part+'.json')));
assert.equal(observed.activation,kappa(readFileSync('dist/'+guest+'.wasm')));
assert.equal(observed.guest??observed.wasm,baseline.guest??baseline.wasm);
comparePlanes(observed,baseline);
NODE
}
ln -s "$root/tools" "$work/tools"
ln -s "$plugin" "$work/plugin"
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
(cd "$work";node "$root/tools/nonlinear-trial.mjs" "$work") > "$result/$name-layers.json"
check_record layers
if [[ "$name" = equations ]];then
  node tools/measure-row-functions.mjs "$work/layers" > "$result/row-costs.json"
  node --input-type=module - "$result" <<'NODE'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const read=dir=>JSON.parse(readFileSync(join(dir,'row-costs.json')));
const a=read(process.argv[2]),b=read('prism');
for(const report of [a,b])for(const item of report.measurements)delete item.micros;
assert.deepEqual(a,b);
NODE
fi
node tools/packet-trial.mjs "$work/layers" > "$result/packing-costs.json"
node --input-type=module - "$result" <<'NODE'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import control from './prism/packing-costs.json' with {type:'json'};
const observed=JSON.parse(readFileSync(join(process.argv[2],'packing-costs.json')));
delete observed.costs;
delete control.costs;
assert.deepEqual(observed,control);
NODE
(cd "$work";node "$root/tools/trace-prism.mjs" "$build" "$work/graph")
node tools/compare-semantic.mjs "$work/graph" "$trace" > "$result/$name-trunk.json"
check_record trunk
