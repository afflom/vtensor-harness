#!/usr/bin/env bash
# Rebuild the independent oracle, then exercise the addressed graph with
# fresh guests in both measurement orders. Use an empty, private directory.
set -euo pipefail
ulimit -c 0
build=$(realpath "${1:?prepared wllama tree}")
work=$(realpath "${2:?empty results directory}")
test -d "$work" && test -z "$(ls -A "$work")" || { echo "Expected an empty results directory" >&2;exit 1; }
cd "$(dirname "$0")/.."
node -e 'process.stdout.write(require("./prism/prompt-demand.json").question)' >"$work/question.txt"
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/prompt-reference.cpp -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$work/reference"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
for(const value of [filenames[0],nativeHost(availableParallelism()).workers])console.log(value);
NODE
)
(cd "$work"; ./reference "$PRISM_ACTIVATION_LIBRARY" "${args[@]}" <question.txt >reference.out 2>reference.log || { tail -c500 reference.log;exit 1; };cat inputs.txt;wc -c *.logits)
node tools/prompt-demand.mjs "$build" "$work" >"$work/prompt-demand.json"
node --input-type=module - "$work/prompt-demand.json" <<'NODE'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import expected from './prism/prompt-demand.json' with {type:'json'};
const actual=JSON.parse(readFileSync(process.argv[2]));
for(const k of ['runtime','reference','question','prompt','activation','binding','wasm'])assert.deepEqual(actual[k],expected[k]);
assert.equal(actual.samples.length,expected.samples.length);
for(const [i,s] of actual.samples.entries()){
  const previous=expected.samples[i];
  assert.equal(s.prefix,previous.prefix);
  assert.equal(s.observed,previous.observed);
  for(const [j,item] of s.boundaries.entries())for(const key of ['name','successor','position','scores','token','words','products','prefixPositions','undemanded'])
    assert.equal(item[key],previous.boundaries[j][key]);
}
NODE
