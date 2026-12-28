#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama tree}")
source=$(realpath "${2:?pinned Muse model directory}")
out=$(realpath "${3:?empty private output directory}")
bash tools/check-raw.sh "$build" "$out"
node tools/raw-comparison.mjs dialogue "$out" python next >"$out/dialogue.json"
node tools/raw-comparison.mjs warm "$out" python next <"$out/grant" >"$out/warm.json"
node tools/dialogue-cli.mjs "$out" >"$out/cli.json"
mkdir -m700 "$out/muse"
g++ -std=c++20 -O2 -ffp-contract=off tools/muse-reference.cpp -lzstd -o "$out/oracle"
mapfile -t files < <(node --input-type=module - <<'NODE'
import archive from './prism/muse/headers.json' with {type:'json'};
for(const f of archive.files)if(['lm_head.weight','model.language_model.embed_tokens.weight',
  'model.language_model.norm.weight'].some(name=>Object.hasOwn(f.tensors,name)))console.log(f.name);
NODE
)
node tools/readout-muse.mjs "$source" "$out/muse" live "$out/oracle" "${files[@]}" 2>"$out/dense.log"
node - "$out" <<'NODE'
const {readFileSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const dir=process.argv[2],read=f=>JSON.parse(readFileSync(join(dir,f+'.json')));
const result={dialogue:read('dialogue'),warm:read('warm'),cli:read('cli'),muse:read('muse/live')};
writeFileSync(join(dir,'observations.json'),JSON.stringify(result,null,2)+'\n');
NODE
node test/dialogue.test.mjs "$out/observations.json"
