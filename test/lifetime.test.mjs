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

test('the linked Wasm memory ceiling is checked against both KV layouts', () => {
  const {browser,native}=read('lifetime');
  const c=browser.context;
  const sum=values=>values.reduce((a,b)=>a+b,0);
  assert.equal(c.logicalCells,product.context);
  assert.ok(c.linearMemoryMaxBytes>0 && c.initialCells>0);
  assert.equal(sum(browser.initialCapacityMiB.KV)*c.logicalCells/c.initialCells,c.projectedFullKvMiB);
  assert.equal(sum(native.initialCapacityMiB.KV),c.projectedFullKvMiB);
  assert.equal(c.kvAloneExceedsAddressSpace,c.projectedFullKvMiB*2**20>c.linearMemoryMaxBytes);
});

test('expert replacement accounts for distinct old and incoming leaves and a shared destination', () => {
  const {width,stride,first,replacement,hit,modelKappa:k,weights}=read('replacement');
  assert.equal(k,modelKappa);
  assert.equal(weights,product.root);
  assert.equal(width*stride,read('lifetime').browser.largestExpertBatch);
  assert.equal(first.readBytes,width*stride);
  assert.equal(replacement.readBytes,width*stride);
  assert.equal(replacement.leafBytesDuringCopy,first.retainedBytes+replacement.readBytes);
  assert.equal(replacement.destinationBytes,replacement.deliveredBytes);
  assert.equal(hit.readBytes,0);
  assert.equal(hit.deliveredBytes,width*stride);
  assert.equal(hit.leafBytesDuringCopy,replacement.retainedBytes);
});

test('the uncapped native reasoning sample completed with visible text and no cgroup OOM', () => {
  const r=read('reasoning');
  assert.equal(r.modelKappa,modelKappa);
  assert.ok(r.done && r.finish==='stop' && r.answer.trim());
  assert.ok(r.reasoningChunks>1 && r.lastReasoningMs>r.firstReasoningMs);
  assert.ok(r.firstTextMs>=r.lastReasoningMs && r.elapsedMs>=r.firstTextMs);
  for (const key of ['oom','oom_kill']) assert.equal(r.after.events[key],r.before.events[key]);
  assert.ok(r.sampledPeak<=r.after.peak && r.sampledPeak>=r.before.current);
  assert.ok(r.minHeadroom>=0 && r.minHeadroom<=r.before.available);
});
