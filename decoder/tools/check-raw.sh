#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama build}")
out=$(realpath "${2:?empty private output directory}")
test -d "$out" && test -z "$(ls -A "$out")"
mkdir "$out/state"
unset LD_LIBRARY_PATH
ggml=.local/build/native;lib=$(realpath "$ggml/build/bin")
g++ -std=c++20 -O2 -I"$ggml/llama.cpp/src" -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/lexicon-reference.cpp -Wl,--no-as-needed -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$out/lexicon"
"$out/lexicon" >"$out/domain.json"
first=$(node --input-type=module -e 'import {filenames} from "./tools/probe-browser.mjs";console.log(filenames[0])')
"$out/lexicon" "$first" "$out/pieces" </dev/null > /dev/null 2>"$out/load.log"

cmp "$out/domain.json" prism/byte-domain.json
node tools/lexical-cases.mjs "$out/pieces" >"$out/cases"
"$out/lexicon" "$first" "$out/check" <"$out/cases" >"$out/expected" 2>"$out/tokenize.log" || { tail -8 "$out/tokenize.log";exit 1; }
cmp "$out/check" "$out/pieces"
node tools/gguf-reader.mjs "$build" | cmp - src/prism/gguf.mjs
node tools/verify-lexicon.mjs "$out" | cmp - prism/lexicon.json
node tools/text-binding.mjs | cmp - prism/text-binding.json
node --input-type=module - "$out" <<'NODE'
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import evidence from './prism/raw.json' with {type:'json'};
for(const [i,name] of ['input','python','next'].entries())
  writeFileSync(join(process.argv[2],name),evidence.node.requests[i].prompt);
NODE
for prompt in input python next; do
  mkdir "$out/$prompt.native"
  bash tools/trace-verification.sh "$out/$prompt.native" "$out/$prompt" >"$out/$prompt.log" 2>&1
done
touch "$out/grant"
for mode in node resume portable;do
 case "$mode" in
 node) set -- input python next;;
 resume) set -- next; node -p 'JSON.stringify(require(process.argv[1]).checkpoint)' "$out/node.json" >"$out/grant";;
 portable) set -- input python;;
 esac
 node tools/raw-comparison.mjs "$mode" "$out" "$@" <"$out/grant" >"$out/$mode.json" 2>"$out/$mode.trace" || { tail -20 "$out/$mode.trace"|cut -c1-180;exit 1; }
 tail -7 "$out/$mode.trace";date -u
done
node tools/raw-comparison.mjs portable "$out" next >"$out/fresh.json" 2>"$out/fresh.trace" || { tail -12 "$out/fresh.trace" |cut -c1-160;exit 1; }
tail -3 "$out/fresh.trace"
npm run --silent complete -- --line <"$out/python" | cmp - "$out/python.native/completion.txt"
node test/raw.test.mjs "$out"
