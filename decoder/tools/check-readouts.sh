#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama build}")
source=$(realpath "${2:?pinned Muse shards}")
out=$(realpath "${3:?empty private output directory}")
test -d "$out" && test -z "$(ls -A "$out")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work"/{prior,store,native,readouts,dense}
python3 tools/prediction-control.py "$build" "$work/lib"
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
g++ -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/vocabulary-reference.cpp -Wl,--no-as-needed -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$work/vocab"
first=$(node --input-type=module -e 'import {filenames} from "./tools/probe-browser.mjs"; console.log(filenames[0])')
"$work/vocab" "$first" >"$work/vocab.bin" 2>"$work/vocab.log"

node --input-type=module - "$work" <<'NODE'
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import prior from './prism/decisions.json' with {type:'json'};
import current from './prism/readouts.json' with {type:'json'};
writeFileSync(join(process.argv[2],'first'),prior.save.prompt);
writeFileSync(join(process.argv[2],'expanded'),current.qwen.resolve.prompt);
NODE
LD_LIBRARY_PATH="$work/lib" bash tools/trace-verification.sh "$work/prior" "$work/first"
node tools/verification-trial.mjs "$build" "$work/prior" "$work/vocab.bin" residual verified save "$work/store" > "$work/original.json"
node --input-type=module - "$work/original.json" <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import prior from './prism/decisions.json' with {type:'json'};
assert.equal(JSON.parse(readFileSync(process.argv[2])).checkpoint.root,prior.save.checkpoint.root);
NODE
env -u LD_LIBRARY_PATH bash tools/trace-verification.sh "$work/native" "$work/expanded"
for phase in evaluate restore resolve;do
    node tools/readout-trial.mjs "$build" "$work/store" "$work/native" "$work/vocab.bin" "$work/readouts" "$phase"
done
g++ -std=c++20 -O2 -ffp-contract=off tools/muse-reference.cpp -lzstd -o "$work/oracle"
mapfile -t files < <(node --input-type=module - <<'NODE'
import archive from './prism/muse/headers.json' with {type:'json'};
for(const f of archive.files)if(['lm_head.weight','model.language_model.embed_tokens.weight',
  'model.language_model.norm.weight'].some(name=>Object.hasOwn(f.tensors,name)))console.log(f.name);
NODE
)
for mode in save resume;do
    node tools/readout-muse.mjs "$source" "$work/dense" "$mode" "$work/oracle" "${files[@]}"
done
node tools/readout-report.mjs "$work/readouts" "$work/dense" > "$out/readouts.json"
node test/readouts.test.mjs "$out/readouts.json"
