#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
build="$work/candidate"
root="$work/target"
out="$work/results"
bash tools/equations/site.sh "$build"
mkdir "$root" "$root/pages" "$root/prism" "$root/tools"
cp pages/stage.sh "$root/pages/"
cp prism/harness-model.json "$root/prism/"
cp tools/worker-identity.mjs "$root/tools/"
ln -s "$PWD/node_modules" "$root/node_modules"
bash "$root/pages/stage.sh" "$build"
rm "$root/node_modules"
cp config.json "$root/"
node --input-type=module - "$root" "$out" <<'JS'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [target,out]=process.argv.slice(2);
assert.deepEqual(JSON.parse(readFileSync(target+'/prism/worker.json')),JSON.parse(readFileSync(out+'/binding.json')).worker);
JS
node tools/shell/compile.mjs "$build" "$root" > "$out/candidate.json"
