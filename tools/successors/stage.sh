#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?pass a prepared wllama tree}")
root=$(realpath -m "${2:?new tree}")
app=examples/main/.build/ui/apps/chat
test ! -e "$root"
mkdir -p "$root"/{esm/wasm,examples/main/.build}
cp "$source"/{check-gguf.mjs,package.json} "$root/"
cp "$source"/esm/index.js "$root/esm/"
cp "$source"/LICENCE "$root/"
mkdir -p "$root/llama.cpp/ui/apps/chat"
cp "$source/llama.cpp/LICENSE" "$root/llama.cpp/"
cp "$source/llama.cpp/ui/apps/chat/LICENSE" "$root/llama.cpp/ui/apps/chat/"
node --input-type=module - "$source" "$root" <<'JS'
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {verifyModule} from './tools/worker-identity.mjs';
import {deployed} from './tools/equations/verify.mjs';
import reference from './prism/activation/browser.json' with {type:'json'};
for(const dir of process.argv.slice(2))assert.deepEqual(verifyModule(dir,reference.worker.modelKappa),reference.worker);
writeFileSync(process.argv[3]+'/esm/wasm/wllama.wasm',deployed());
JS
cp -r "$source/examples/main/overlay" "$root/examples/main/"
rsync -a --exclude=node_modules --exclude=.svelte-kit --exclude=dist "$source/examples/main/.build/ui" "$root/examples/main/.build/"
ln -s "$source/$app/node_modules" "$root/$app/node_modules"
node tools/successors/site.mjs "$root"
