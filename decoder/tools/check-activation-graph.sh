#!/usr/bin/env bash
# Rebuild both mathematical profiles and independently execute all comparisons.
set -euo pipefail
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama tree}")
weights=$(realpath "${2:?authenticated decoder operands directory}")
headers=$(realpath "${3:?Node include directory}")
result=$(realpath "${4:?empty results directory}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
export PRISM_ACTIVATION_LIBRARY=$(realpath .local/build/provider/release/libvtensor_backend.so)
mkdir "$work"/{b,trace,encoded,matched,cargo}
bash tools/build-activation-graph.sh "$work/activation-graph.wasm"
bash tools/build-encoded-graph.sh "$work/cargo"
cmp dist/activation-graph.wasm "$work/activation-graph.wasm"
cmp dist/encoded-graph.wasm "$work/cargo/encoded-graph.wasm"
for target in thumbv7em-none-eabihf x86_64-unknown-linux-gnu;do
  rustc --edition=2021 --target "$target" -O --crate-type rlib prism/products/activation-graph.rs -o "$work/$target.rlib"
done
cp tools/{activation-reference.hpp,decoder-reference.cpp,attention-reference.hpp,trunk-reference.hpp} "$work/b/"
patch --batch --fuzz=0 -d "$work/b" -p1 <tools/activation-reference.patch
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
node tools/activation-trial.mjs "$work" > "$result/activation-layers.json"
cp "$work/b/"* tools/dot-profile.hpp "$work/encoded/"
patch --batch --fuzz=0 -d "$work/encoded" -p1 <tools/dot-profile.patch
cp "$work/encoded/"{*.hpp,decoder-reference.cpp} tools/provider-product.hpp "$work/matched/"
patch --batch --fuzz=0 -d "$work/matched" -p1 <tools/provider-product.patch
"${cxx[@]}" "$work/encoded/decoder-reference.cpp" "${libs[@]}" -lggml-cpu -o "$work/encoded/profile"
"${cxx[@]}" "$work/matched/decoder-reference.cpp" "${libs[@]}" -o "$work/matched/profile"
g++ -std=c++20 -O2 -fPIC -shared -I"$headers" -I"$ggml/llama.cpp/ggml/include" \
  tools/encoded-rows.cpp -L"$lib" -Wl,-rpath,"$lib" -lggml-cpu -lggml-base -ldl -o "$work/encoded/encoded.node"
node tools/activation-trajectory.mjs "$build" "$work/encoded" encoded "$lib" > "$result/activation-trunk.json"
node tools/activation-trajectory.mjs "$build" "$work/matched" provider > "$result/provider-trajectory.json"
cmp "$result/provider-trajectory.json" prism/provider-trajectory.json
"${cxx[@]}" -I"$ggml/llama.cpp/include" tools/provider-observe.cpp "${libs[@]}" -lllama -o "$work/observe"
mapfile -t args < <(node --input-type=module - <<'NODE'
import {availableParallelism} from 'node:os';
import {nativeHost} from './src/prism/provider.mjs';
import {filenames} from './tools/probe-browser.mjs';
import report from './prism/trunk.json' with {type:'json'};
import trial from './prism/trunk-native.json' with {type:'json'};
for(const value of [filenames[0],nativeHost(availableParallelism()).workers,
    'l_last-'+report.layout[1].prefix.split('.')[1],trial.rows[0].input])console.log(value);
NODE
)
(cd "$work/trace" && "$work/observe" "$PRISM_ACTIVATION_LIBRARY" "${args[@]}" >scores.log)
node tools/provider-boundary.mjs "$work" > "$result/provider-boundary.json"
node tools/restart-trial.mjs "$build" "$work" vtensor > "$result/provider-restart.json"
