#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Bind the selected Pages worker, then use the same dependency order and
# edition checks as a complete release. No native build or service changes.
node tools/linear-use/delivery.mjs prism/linear-use issue
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {flows} from './tools/qualify-release.mjs';
import {writeRecord} from './tools/qualify-flows.mjs';
const path='decoder/distribution.json',before=readFileSync(path);
const manifest=JSON.parse(before);
const witness='prism/linear-use/lifecycle.json';
assert(readFileSync('test/pages.test.mjs','utf8').includes('../'+witness));
try{
  if(!manifest.paths.includes(witness)){
    manifest.paths.push(witness);
    writeRecord(path,manifest);
  }
  await flows();
}catch(error){
  writeFileSync(path,before);
  throw error;
}
JS
