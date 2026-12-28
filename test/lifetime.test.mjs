import {decodeWindow} from '../tools/measure-fresh.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { product } from '../src/prism/qwen.mjs';
import { modelKappa } from '../src/prism/admission.mjs';

const read = name => JSON.parse(readFileSync('prism/'+name+'.json'));
test('cache-mounted chat evidence stays distinct from a deployed cache check', () => {
  const sample = read('chat-execution');
  const release = read('release-0.7.18');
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
  const {verificationBytes,transportReservedBytes,transportPeakBytes}=b.external;
  assert.equal(verificationBytes,2*read('verifier').bytes);
  assert.equal(b.admissionBytes,b.weightEstimate-b.retained+b.arenaBytes+verificationBytes+transportReservedBytes);
  assert.ok(transportPeakBytes>0 && transportPeakBytes<=transportReservedBytes);
  for(const [key,value] of Object.entries({...b.plan,...b.settlement,...b.external}))
    assert.equal(value,release.coding.costs[key]);
  assert.equal(b.coding.retainedAfter,release.coding.costs.residentBytes);
  assert.equal(b.coding.gatheredBytes,release.coding.costs.gatheredBytes);
  const {poolLiveBytes,poolCapacityBytes,kvResidentBytes}=release.coding.costs;
  assert.equal(b.coding.retainedAfter+kvResidentBytes,poolLiveBytes);
  assert.ok(poolLiveBytes<=poolCapacityBytes);
  assert.equal(report.physicalPeakBytes,null);
});

test('the verifier reservation matches the actual pinned module memory',()=>{
  const measured=JSON.parse(execFileSync(process.execPath,['tools/check-verifier.mjs']));
  assert.deepEqual(measured,read('verifier'));
});

test('OpenCode defaults choose the tool-capable agent and local provider together', () => {
  const config = JSON.parse(execFileSync(process.execPath,['tools/opencode.mjs']));
  const agent = config.agents[config.default_agent];
  assert.equal(agent.model,config.model);
  assert.equal(agent.mode,'primary');
  assert.deepEqual(Object.keys(config.agents),[config.default_agent]);
  assert.deepEqual(agent.permissions,[{action:'*',resource:'*',effect:'ask'}]);
  assert.equal(config.model,product.id+'/'+product.id);
  assert.equal(config.providers[product.id].models[product.id].capabilities.tools,true);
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
  const costs=read('verification').coding.costs;
  assert.equal(c.kvResidentBytes,costs.kvResidentBytes);
  assert.ok(c.kvResidentBytes>0 && c.kvResidentBytes<=costs.kvReservedBytes);
  assert.ok(c.kvResidentBytes<c.linearMemoryMaxBytes);
  assert.ok(costs.graphBytes>0 && costs.graphScratchBytes>0);
  assert.ok(costs.graphBytes+costs.graphScratchBytes<=costs.graphCapacityBytes);
});

test('expert replacement installs once and hits deliver addresses without payload copies', () => {
  const {width,stride,first,replacement,hit,restored,modelKappa:k,weights}=read('replacement');
  assert.equal(k,modelKappa);
  assert.equal(weights,product.root);
  assert.equal(width*stride,read('lifetime').browser.largestExpertBatch);
  assert.equal(first.readBytes,width*stride);
  assert.equal(replacement.readBytes,width*stride);
  assert.equal(replacement.poolRetiredBytes,first.retainedBytes);
  assert.equal(replacement.installedBytes,replacement.readBytes);
  for(const run of [first,replacement,hit]){
    assert.equal(run.poolPeakBytes,width*stride);
    assert.equal(run.descriptorBytes,width*Uint32Array.BYTES_PER_ELEMENT);
    assert.equal(run.logicalBytes,width*stride);
  }
  assert.equal(hit.readBytes,0);
  assert.equal(first.verifiedBytes,width*stride);
  assert.equal(replacement.verifiedBytes,width*stride);
  assert.equal(hit.verifiedBytes,0);
  assert.equal(restored.verifiedBytes,0);
  assert.equal(restored.readBytes,width*stride);
  assert.equal(restored.installedBytes,restored.readBytes);
  assert.equal(restored.poolAllocations,first.poolAllocations);
  assert.equal(restored.poolPressure,0);
  assert.equal(hit.installedBytes,0);
});

test('the v0.7.18 uncapped native reasoning sample completed with visible text and no cgroup OOM', () => {
  const r=read('reasoning');
  assert.equal(r.modelKappa,read('release-0.7.18').modelKappa);
  assert.ok(r.done && r.finish==='stop' && r.answer.trim());
  assert.ok(r.reasoningChunks>1 && r.lastReasoningMs>r.firstReasoningMs);
  assert.ok(r.firstTextMs>=r.lastReasoningMs && r.elapsedMs>=r.firstTextMs);
  for (const key of ['oom','oom_kill']) assert.equal(r.after.events[key],r.before.events[key]);
  assert.ok(r.sampledPeak<=r.after.peak && r.sampledPeak>=r.before.current);
  assert.ok(r.minHeadroom>=0 && r.minHeadroom<=r.before.available);
});

test('Qwen keeps its ordered attention distribution across the first extent boundary',()=>{
  const report=read('context-comparison');
  const reference=read('context-reference');
  const release=read('verification');
  assert.equal(report.modelKappa,modelKappa);
  assert.equal(report.wasmSha256,release.wasmSha256);
  assert.notEqual(report.wasmSha256,reference.wasmSha256);
  assert.equal(report.resident.microBatch,reference.resident.microBatch);
  assert.ok(report.paged.microBatch<report.resident.microBatch);
  for (const run of [report.paged,report.resident]) {
    assert.deepEqual(run.prediction,reference.resident.prediction);
    assert.equal(run.usage.prompt,report.paged.microBatch+1);
    assert.equal(run.usage.prefill,run.usage.prompt);
    assert.equal(run.usage.generated,1);
    assert.ok(run.kv.kvHits>0 && run.kv.kvTransitions>0);
    assert.equal(run.kv.kvReadBytes,0);
    assert.equal(run.kv.kvWriteBytes,0);
    assert.equal(run.kv.kvClaimBytes-run.kv.kvReleaseBytes,run.kv.kvResidentBytes);
    assert.ok(run.kv.poolLiveBytes<=run.kv.poolCapacityBytes);
  }
});

test('fresh streamed answers distinguish first-use work, restored weights and direct consumption',()=>{
  const run=read('representation-comparison');
  const release=read('leaf-browser-control');
  assert.equal(run.candidate.modelKappa,release.modelKappa);
  assert.equal(run.weights,release.weights);
  assert.equal(run.candidate.modelKappa,read('harness-model').facets.desiredState.execution.schedule.routed.control);
  assert.equal(run.candidate.wasmSha256,release.wasmSha256);
  assert.equal(run.request.cache_prompt,false);
  assert.ok(run.text.trim());
  assert.equal(run.singlePositionBytes,release.cold.gatheredBytes);
  for (const trial of [...run.baseline.trials,...run.candidate.trials])
    assert.deepEqual(trial.postVisible,decodeWindow(trial,release.cold));
  for (const {metrics:m,costs:c} of run.candidate.trials) {
    assert.ok(m.firstMs>0 && m.totalMs>m.firstMs && m.outputTokens>1);
    assert.equal(m.promptTokens,run.baseline.mean.promptTokens);
    assert.equal(m.outputTokens,run.baseline.mean.outputTokens);
    assert.equal(c.crossVisitCount,0);
    assert.equal(c.firstReadBytes,c.firstVerifyBytes);
    assert.equal(c.firstReadBytes+c.withinReadBytes,c.localBytes);
    assert.equal(c.firstInstallBytes+c.withinInstallBytes,c.localBytes);
    assert.equal(c.withinVerifyBytes,0);
    assert.equal(c.withinReadBytes+c.withinResidentBytes,c.withinVisitBytes);
    assert.ok(c.withinResidentBytes>0 && c.withinReadBytes>0);
    assert.equal(c.poolPressure,0);
  }
});

test('the Codex profile leaves client tools and authorization to the host',()=>{
  const probe = 'data:text/javascript,'+encodeURIComponent(`
    globalThis.fetch=async()=>Response.json(${JSON.stringify({
      id:product.id,meta:{n_ctx:product.context},
      capabilities:{tools:true,reasoning:[],input:['text']}
    })});`);
  const generate=mode=>execFileSync(process.execPath,
    ['--import',probe,'tools/codex.mjs',mode],{encoding:'utf8'});
  const {models:[model]}=JSON.parse(generate('catalog'));
  assert.equal(model.shell_type,'unified_exec');
  assert.equal(model.context_window,product.context);
  assert.ok(Array.isArray(model.experimental_supported_tools));
  const profile=generate('profile');
  assert.match(profile,/wire_api = "responses"/);
  assert.doesNotMatch(profile,/disabled|\[features\]|\[mcp_servers\.|approval_policy|sandbox_mode/);
});
