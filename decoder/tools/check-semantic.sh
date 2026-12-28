#!/usr/bin/env bash
# Independently reproduce the decoder, full graph and fresh process comparisons.
ulimit -c 0
set -euo pipefail
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama tree}")
weights=$(realpath "${2:?authenticated decoder operands directory}")
result=$(realpath "${3:?empty results directory}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
mkdir "$work"/{b,trace,graph,guest,cargo}
bash tools/check-recurrence.sh
bash tools/check-row-targets.sh
mkdir "$work/planes"
bash tools/build-nonlinear.sh "$work/planes" planes
cmp dist/planes.wasm "$work/planes/planes.wasm"
bash tools/check-planes.sh
mkdir "$work/prediction"
bash tools/check-prediction.sh "$build" "$work/prediction"
mkdir "$work/ranking" "$work/ranking/native"
bash tools/check-rank.sh "$work/ranking"
bash tools/trace-rank.sh "$work/ranking/native"
node tools/rank-trial.mjs "$build" "$work/ranking/native"
node tools/rank-vectors.mjs "$work/ranking" "$work/ranking/native" > "$result/rank.json"
cmp prism/rank.json "$result/rank.json"
mkdir "$work/equations"
bash tools/build-nonlinear.sh "$work/equations" equations
cmp dist/equations.wasm "$work/equations/equations.wasm"
bash tools/build-nonlinear.sh "$work/guest"
bash tools/build-encoded-graph.sh "$work/cargo"
cmp dist/nonlinear.wasm "$work/guest/nonlinear.wasm"
cmp dist/encoded-graph.wasm "$work/cargo/encoded-graph.wasm"
mkdir "$work/direct"
bash tools/build-encoded-graph.sh "$work/direct" direct
cmp dist/direct-graph.wasm "$work/direct/direct-graph.wasm"
bash tools/build-encoded-graph.sh "$work/direct" factored
cmp dist/factored-graph.wasm "$work/direct/factored-graph.wasm"
bash tools/build-encoded-graph.sh "$work/direct" compiled
cmp dist/compiled-graph.wasm "$work/direct/compiled-graph.wasm"
bash tools/build-encoded-graph.sh "$work/direct" oriented
cmp dist/oriented-graph.wasm "$work/direct/oriented-graph.wasm"
bash tools/check-packet-targets.sh
bash tools/check-contractions.sh
cp tools/{activation-reference.hpp,decoder-reference.cpp,attention-reference.hpp,trunk-reference.hpp} "$work/b/"
patch --batch --fuzz=0 -d "$work/b" -p1 <tools/activation-reference.patch
patch --batch --fuzz=0 -d "$work/b" -p1 <tools/nonlinear-reference.patch
cxx=(g++ -ffp-contract=off -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/ggml/src")
libs=(-L"$lib" -Wl,-rpath,"$lib" -lggml -lggml-base)
"${cxx[@]}" "$work/b/decoder-reference.cpp" "${libs[@]}" -o "$work/plugin"
# Share only the read-only operands. The settings, inputs and checkpoints
# are created in the private scratch directory.
node --input-type=module - "$work" "$weights" <<'NODE'
import {mkdirSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import spec from './prism/decoder-operands.json' with {type:'json'};
const [work,source]=process.argv.slice(2);
for(const name of ['qwen','muse']){
  const path=join(work,'layers',name);
  mkdirSync(path,{recursive:true});
  for(const {role} of spec[name].weights)symlinkSync(join(source,name,role),join(path,role));
}
NODE
node tools/nonlinear-trial.mjs "$work" >"$result/nonlinear-layers.json"
cmp prism/nonlinear-layers.json "$result/nonlinear-layers.json"
node tools/measure-recurrence.mjs "$work/layers/qwen/reference" >"$result/recurrence-costs.json"
node tools/measure-history.mjs "$work/layers/qwen" >"$result/history-costs.json"
node --input-type=module - "$result/history-costs.json" <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import control from './prism/history-costs.json' with {type:'json'};
const actual=JSON.parse(readFileSync(process.argv[2]));
for(const sample of [actual,control])for(const t of sample.trials)delete t.micros;
assert.deepEqual(actual,control);
NODE
"${cxx[@]}" -I"$ggml/llama.cpp/include" tools/trace-trunk.cpp -lllama "${libs[@]}" -o "$work/trace-trunk"
node tools/trace-prism.mjs "$build" "$work/graph"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
import trial from './prism/trunk-native.json' with {type:'json'};
for(const value of [filenames[0],nativeHost(availableParallelism()).workers,
  ...trial.rows.map(r=>r.input)])console.log(value);
NODE
)
(cd "$work/trace"; "$work/trace-trunk" "$PRISM_ACTIVATION_LIBRARY" "${args[@]}")
node tools/compare-semantic.mjs "$work/graph" "$work/trace" >"$result/semantic-trunk.json"
cmp prism/semantic-trunk.json "$result/semantic-trunk.json"
bash tools/check-factors.sh "$build" "$weights" "$work/layers" "$work/trace" "$result"
cmp prism/factor-trunk.json "$result/factor-trunk.json"
bash tools/check-packing.sh "$build" "$weights" "$work/plugin" "$work/trace" "$result"
bash tools/check-packing.sh "$build" "$weights" "$work/plugin" "$work/trace" "$result" equations
cmp prism/equations-layers.json "$result/equations-layers.json"
cmp prism/equations-trunk.json "$result/equations-trunk.json"
bash tools/check-packing.sh "$build" "$weights" "$work/plugin" "$work/trace" "$result" planes
cmp prism/planes-layers.json "$result/planes-layers.json"
cmp prism/planes-trunk.json "$result/planes-trunk.json"
mkdir "$work/orientation" "$work/prompt"
"${cxx[@]}" -I"$ggml/llama.cpp/include" tools/prompt-reference.cpp -lllama "${libs[@]}" -o "$work/prompt-reference"
printf %s 'const isOdd = n =>' >"$work/prompt/question.txt"
(cd "$work/prompt"; "$work/prompt-reference" "$PRISM_ACTIVATION_LIBRARY" "${args[@]:0:2}" <question.txt >reference.out 2>reference.log)
bash tools/check-orientation.sh "$build" "$weights" "$work/plugin" "$work/trace" "$work/orientation" "$work/prompt"
for part in layers trunk costs prompt;do
  cp "$work/orientation/$part.json" "$result/orientation-$part.json"
done
for part in layers trunk;do cmp "prism/orientation-$part.json" "$result/orientation-$part.json";done
# Preserve the earlier two-guest report interface for comparison callers.
node --input-type=module - "$result/factor-costs.json" >"$result/contraction-costs.json" <<'NODE'
import {readFileSync} from 'node:fs';
const report=JSON.parse(readFileSync(process.argv[2]));
delete report.guests.factored;
for(const table of [report.costs,report.ordered])for(const row of Object.values(table))delete row.factored;
console.log(JSON.stringify(report,null,2));
NODE
node tools/measure-attention.mjs "$work/trace" >"$result/attention-costs.json"
node --input-type=module - "$result/attention-costs.json" <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import reference from './prism/attention-costs.json' with {type:'json'};
const run=JSON.parse(readFileSync(process.argv[2]));
for(const subject of [run,reference])
  for(const key of ['native','sparse'])for(const t of subject[key].trials)delete t.ms;
assert.deepEqual(run,reference);
NODE
node tools/restart-trial.mjs "$build" "$work" semantic >"$result/semantic-restart.json"
