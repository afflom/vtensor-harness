#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
weights=$(realpath "${1:?authenticated layer operands}")
ggml=$(realpath "${2:?prepared native GGML directory}")
export PRISM_ACTIVATION_LIBRARY=$(realpath "${3:?verified vTensor activation library}")
lib=$(realpath "$ggml/build/bin")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/b"
cp tools/{activation-reference.hpp,decoder-reference.cpp,attention-reference.hpp,trunk-reference.hpp} "$work/b/"
patch --silent --batch --fuzz=0 -d "$work/b" -p1 <tools/activation-reference.patch
patch --silent --batch --fuzz=0 -d "$work/b" -p1 <tools/nonlinear-reference.patch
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
node tools/relation-trial.mjs "$work"
