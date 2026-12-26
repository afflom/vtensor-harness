import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import graph from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import { address } from '../src/prism/admission.mjs';
import { product } from '../src/prism/qwen.mjs';
import { patchSet } from '../tools/release-contract.mjs';
import { parseManifest } from '../node_modules/prism-code/src/manifest.mjs';

test('deferred expert identities belong to this graph and ordered Qwen release', () => {
  assert.equal(catalog.root, product.root);
  assert.equal(catalog.shards.length, product.shards.length);
  assert.equal(address(catalog), graph.facets.desiredState.execution.paging.catalog);
});

test('every native, browser and shared runtime patch is bound to Prism', () => {
  assert.equal(patchSet(),graph.facets.desiredState.runtime.patchKappa);
});

test('both build targets, npm metadata and download links select one release', () => {
  for (const path of ['package.json','package-lock.json']) {
    const metadata = JSON.parse(readFileSync(path));
    assert.equal(metadata.name,product.id);
    assert.equal(metadata.version,product.version);
  }
  for (const target of ['browser','node']) {
    const {manifest} = parseManifest(readFileSync('prism.toml','utf8'),{target});
    assert.equal(manifest.application.name, product.id);
    assert.equal(manifest.application.version, product.version);
  }
  const docs = readFileSync('README.md','utf8');
  for (const link of [product.download,product.download+'.sha256']) assert.ok(docs.includes('('+link+')'));
  assert.equal(graph.facets.desiredState.runtime.native.artifact,product.id);
  const [source,revision] = readFileSync('tools/kernels.lock','utf8').split('\n').find(s=>s.startsWith('vTensor ')).split(' ');
  assert.equal(source,'vTensor');
  assert.equal(revision,graph.facets.desiredState.runtime.native.vTensor);
});
