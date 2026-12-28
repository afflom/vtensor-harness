#!/usr/bin/env bash
# The pinned trace driver opens its projection module at a fixed relative path.
# Bind the new executable in a private working directory, leaving the original
# binary and the historical numerical record untouched.
set -euo pipefail
ulimit -c 0
cd "$(dirname "$0")/.."
root=$PWD
build=$(realpath "${1:?prepared wllama tree}")
weights=$(realpath "${2:?verified layer weights}")
layers=$(realpath "${3:?independent layer observations}")
native=$(realpath "${4:?independent full trajectory}")
result=$(realpath "${5:?output directory}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work"/{dist,graph}
cp dist/factored-graph.wasm "$work/dist/direct-graph.wasm"
cp dist/nonlinear.wasm "$work/dist/"
node tools/measure-contractions.mjs "$weights" "$layers" >"$result/factor-costs.json"
(cd "$work";node "$root/tools/trace-prism.mjs" "$build" "$work/graph")
node tools/compare-semantic.mjs "$work/graph" "$native" >"$result/factor-trunk.json"
node --input-type=module - "$result" <<'NODE'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from './node_modules/prism-code/src/blake3.mjs';
import earlier from './prism/semantic-trunk.json' with {type:'json'};
import prices from './prism/contraction-costs.json' with {type:'json'};
const load=file=>JSON.parse(readFileSync(join(process.argv[2],file)));
const current=load('factor-trunk.json'),trial=load('factor-costs.json');
assert.equal(current.wasm,kappa(readFileSync('dist/factored-graph.wasm')));
assert.equal(current.wasm,trial.guests.factored);
assert.equal(earlier.wasm,trial.guests.direct);
for(const key of ['binding','steps','tokens','comparisons','contraction','laws','activation','sources'])
  assert.deepEqual(current[key],earlier[key],key);
for(const key of ['workload','counts','equations','operands','coefficient'])
  assert.deepEqual(trial[key],prices[key],key);
NODE
