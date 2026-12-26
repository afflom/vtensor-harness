// Capture an independently checkable LexLean source reference. This records
// provenance of the formal Atlas, without attributing a model proof to it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';

const [checkout] = process.argv.slice(2);
assert.ok(checkout, 'Pass the UOR-Foundation/LexLean checkout');
async function git(...args) {
  return (await promisify(execFile)('git', ['-C', checkout, ...args])).stdout.trim();
}
const project = 'examples/uor-atlas';
const root = join(checkout, project);
const expected = join(root,'expected/build');
const bytes = readFileSync(join(expected,'manifest.json'));
const manifest = JSON.parse(bytes);
assert.equal(manifest.project,'uor-atlas');
assert.equal(manifest.spec,'lexlean/build-manifest/1');
assert.equal(await git('status','--porcelain','--',project),'');
const source = manifest.inputs.filter(i=>i.kind==='source');
const lean = manifest.outputs.filter(i=>i.kind==='lean');
assert.ok(source.length && lean.length && source.some(i=>i.path==='src/Atlas.lex.tex'));
for (const [dir,entries] of [[root,source],[expected,lean]]) {
  for (const {path,byte_length,sha256} of entries) {
    const data = readFileSync(join(dir,path));
    assert.equal(data.length,byte_length,path);
    assert.equal(createHash('sha256').update(data).digest('hex'),sha256,path);
  }
}
const ref = {
  repository:'https://github.com/UOR-Foundation/LexLean',
  revision: await git('rev-parse','HEAD'),
  project, sourceTree: await git('rev-parse','HEAD:'+project+'/src'),
  manifestKappa:kappa(bytes), sourceFiles:source.length, leanFiles:lean.length,
  sourceId:manifest.source_id, semanticId:manifest.semantic_id, buildId:manifest.build_id,
  compiler:manifest.compiler, lean:manifest.lean_toolchain,
  scope:'LexLean Atlas source and emitted Lean identities. No inference or trained-weight theorem is implied.'
};
console.log(JSON.stringify(ref,null,2));
