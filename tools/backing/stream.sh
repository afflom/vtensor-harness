#!/usr/bin/env bash
# Exercise the entire shipped image through independent streaming consumers.
set -euo pipefail
cd "$(dirname "$0")/../.."
folder=${1:?verified model folder}
dir=${2:?new output directory}
mkdir "$dir"
mkfifo "$dir/check"
trap 'rm -f "$dir/check"' EXIT
sha256sum <"$dir/check" >"$dir/digest" &
reader=$!
node tools/backing/archive.mjs "$folder" - 2>"$dir/archive.json" |
  tee "$dir/check" | tar --ignore-zeros --list --file=- >"$dir/members"
wait "$reader"
node --input-type=module - "$dir" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const read=name=>readFileSync(join(process.argv[2],name),'utf8').trim();
const archive=JSON.parse(read('archive.json'));
assert.equal(archive.sha256,read('digest').split(/\s/)[0]);
const files=read('members').split('\n');
assert.equal(files.length,archive.files);
assert.equal(new Set(files).size,archive.files);
for(const path of ['start.py','site/index.html','model/prism.img','model/site/catalog.json','model/site/headers.bin'])
  assert(files.includes(path));
console.log(archive);
JS
