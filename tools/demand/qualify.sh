#!/usr/bin/env bash
# Derive both workers from the prepared RC 11 release, compare their
# timings separately from the instrumented whole-route confirmation.
set -euo pipefail
cd "$(dirname "$0")/../.."
control=$(realpath "${1:?prepared RC 11 wllama tree}")
out=$(realpath "${2:?new output directory}")
mkdir "$out"
umask 077
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
node tools/demand/kernel.mjs "$d/read.json"
cmp "$d/read.json" prism/demand/read.json
cp "${3:?fresh source observation}" "$out/source.json"
cp "$d/read.json" "$out/"
candidate="$d/candidate"
mkdir -p "$candidate"/{esm/wasm,src/workers-code,tools}
cp "$control/esm/index.js" "$candidate/esm/"
cp "$control/src/workers-code/llama-cpp.js" "$candidate/src/workers-code/"
cp _app/immutable/assets/wllama.*.wasm "$candidate/esm/wasm/wllama.wasm"
ln -s "$control/examples" "$control/check-gguf.mjs" "$candidate/"
(cd "$candidate" && node "$OLDPWD/pages/bind-worker.mjs")
cmp "$control/esm/index.js" "$candidate/esm/index.js"
node tools/demand/lower.mjs "$d/emitter" "$candidate"
node tools/demand/pair.mjs "$control" "$candidate" >"$d/times"
node --input-type=module - "$d/times" "$out/paired.json" <<'JS'
import {readFileSync} from 'node:fs';
import {writeRecord} from './tools/qualify-flows.mjs';
writeRecord(process.argv[3],readFileSync(process.argv[2],'utf8').trim().split('\n').map(s=>JSON.parse(s)));
JS
# The full application test includes the host-side OTel boundary. Keep the
# control directory immutable and only stage the necessary generated assets.
ui="$d/ui"
mkdir -p "$ui/examples/main"
cp -r "$candidate/esm" "$ui/"
cp -r "$control/examples/main/overlay" "$ui/examples/main/"
ln -s "$control/check-gguf.mjs" "$ui/"
rel=examples/main/.build/ui/apps/chat
mkdir -p "$ui/$rel/src/lib/wllama"
cp "$control/$rel/src/lib/wllama/weight-reader.mjs" "$ui/$rel/src/lib/wllama/"
ln -s "$control/$rel/node_modules" "$ui/$rel/"
node tools/demand/reader.mjs "$ui" "$out/reader.json"
ln -s "$PWD/src/prism" "$candidate/src/"
node tools/demand/outcomes.mjs "$candidate" "$ui" "$out"
node tools/demand/verify.mjs "$out" issue
