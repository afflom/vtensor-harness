import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { product } from '../src/prism/qwen.mjs';
import { modelKappa } from '../src/prism/admission.mjs';

const read = name => JSON.parse(readFileSync('prism/'+name+'.json'));
test('cache-mounted chat evidence stays distinct from a deployed cache check', () => {
  const sample = read('chat-execution');
  const release = read('verification');
  for (const key of ['modelKappa','weights','executableSha256','wasmSha256']) {
    assert.equal(sample[key],release[key]);
  }
  assert.equal(sample.browser.discoveryTested,false);
  assert.equal(sample.browser.returnedToSend,true);
  assert.ok(sample.browser.answer.trim() && sample.browser.elapsedMs>0);
});

test('checkpoint extent inventory separates retained capacity from bytes transported', () => {
  const report = read('lifetime');
  const release = read('verification');
  const {files,browser:b} = report;
  assert.equal(report.modelKappa,modelKappa);
  assert.equal(report.weights,product.root);
  assert.equal(report.checkpointBytes,product.size);
  assert.equal(Object.values(files).reduce((n,g)=>n+g.bytes,report.headerBytes),product.size);
  assert.equal(Object.values(files).reduce((n,g)=>n+g.count,0),report.tensors);
  assert.equal(b.weightEstimate,product.size-b.indexBytes+b.workspaceBytes+b.retained);
  assert.equal(b.admissionBytes,b.weightEstimate+b.arenaBytes);
  assert.equal(b.coding.retainedAfter,release.coding.costs.residentBytes);
  assert.equal(b.coding.gatheredBytes,release.coding.costs.gatheredBytes);
  assert.ok(b.coding.retainedAfter<=b.retained);
  assert.equal(report.physicalPeakBytes,null);
});

test('OpenCode defaults choose the dedicated text agent and local provider together', () => {
  const config = JSON.parse(execFileSync(process.execPath,['tools/opencode.mjs']));
  const agent = config.agents[config.default_agent];
  assert.equal(agent.model,config.model);
  assert.equal(agent.mode,'primary');
  assert.equal(config.model,product.id+'/'+product.id);
  assert.equal(config.providers[product.id].models[product.id].capabilities.tools,product.tools);
});
