#!/usr/bin/env bash
# Start from the separate scratch tree produced by qualify.sh, retaining
# its diagnostic image. The executable trial omits the direct dot and census.
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama source tree}")
scratch=$(realpath "${2:?completed quotient scratch}")
image=esm/wasm/wllama.wasm
root=$scratch/wasm
cmp "$scratch/numerical/$image" "$root/$image"
cmp "$scratch/control/$image" "$root/incumbent.wasm"
cmp prism/quotient/binding.json "$root/quotient.json"
node --input-type=module - "$root" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {arithmetic,derive} from './tools/quotient/lower.mjs';
import {identity} from './src/prism/intent.mjs';
import witness from './prism/quotient/binding.json' with {type:'json'};
const {entry,body}=arithmetic(derive().plan,witness.tileRows);
for(const [index,file,suffix] of [[1,'rows.rs',body],[2,'lib.rs',entry]]){
  const path=process.argv[2]+'/activations/src/'+file;
  const text=readFileSync(path,'utf8');
  assert.equal(identity(text),witness.target[index]);
  assert(text.endsWith('\n'+suffix));
  const original=text.slice(0,-suffix.length-1);
  assert.equal(identity(original),witness.source[index]);
  writeFileSync(path,original);
}
JS
mv "$root/original.c" "$root/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.c"
cp "$root/incumbent.wasm" "$root/$image"
script=tools/quotient/build.sh
bash -c "$(sed 's@tools/quotient/lower.mjs@tools/quotient/team.mjs@;s/>quotient.json/>team.json/' "$script")" "$script" "$upstream" "$root"
cp -a "$scratch/control" "$scratch/grouped"
cp "$root/$image" "$scratch/grouped/$image"
cp "$root/team.json" "$scratch/results/team.json"
node tools/quotient/trial.mjs "$scratch/grouped" "$scratch/control/$image" prefill >"$scratch/results/trials.jsonl"
jq -s . "$scratch/results/trials.jsonl" >"$scratch/results/trials.json"
