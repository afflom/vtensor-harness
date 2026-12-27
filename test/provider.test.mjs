import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { encodeHost, checkHost, nativeHost, browserHost } from '../src/prism/provider.mjs';
import { product } from '../src/prism/qwen.mjs';
import { loadOptions } from '../pages/startup.mjs';
import { sequenceGrants } from '../src/prism/grant.mjs';
import { policy, modelKappa } from '../src/prism/admission.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};

const {execution,storage}=graph.facets.desiredState;
test('one observed provider binds the graph, weights, host surface and CPU grant',async t=>{
  const width=availableParallelism();
  const provider=nativeHost(width);
  assert.equal(provider.workers,width);
  const digest=kappa(encodeHost([modelKappa,product.root,provider.surface],width,width));
  assert.equal(checkHost(provider,execution.nativeGraph,product.root),digest);
  assert.notEqual(nativeHost(width+1).providerKappa,digest);
  assert.throws(()=>checkHost({...provider},execution.nativeGraph,product.root));
  assert.throws(()=>checkHost(provider,execution.browserGraph,product.root));
  assert.throws(()=>checkHost(provider,execution.nativeGraph,modelKappa));
  assert.throws(()=>nativeHost(0));
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const grant=sequenceGrants(product.root,undefined,execution.nativeGraph,provider)(
    {messages:[{role:'user',content:'private'}]},product.context);
  const active=grant.observe(sdk.begin('gen_ai.chat'));
  const receipt=active.end('cancelled');
  assert.equal(receipt.providerKappa,digest);
  const {spans:[span]}=await sdk.snapshot();
  assert.equal(span.attributes['prism.provider.kappa'],digest);
  assert.equal(span.attributes['vtensor.cpu.workers'],width);
  assert.ok(!JSON.stringify(span).includes(receipt.input));
});

test('browser memory comes from the linked heap and the admitted tensor geometry',()=>{
  const memory=new WebAssembly.Memory({initial:Math.ceil(storage.ring.ringOffset/65536)});
  const bridge=new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/harness.wasm')),{env:{memory}});
  const heap=bridge.exports.__heap_base.value;
  assert.equal(execution.host.bridgeHeap,heap);
  const pages={...product,roles:execution.prediction.roles,routingWidth:policy.maxCredits+1,workspaceBytes:32768,pageBytes:1024};
  const options=loadOptions({nThreads:3},5);
  const a=browserHost(options,pages,{},5);
  assert.equal(a.workers,3);
  assert.equal(a.ring.ringSlots,Math.min(pages.routingWidth,policy.maxCredits,graph.facets.api.browser.limits.occupancyBits));
  assert.equal(a.ring.slotBytes,pages.workspaceBytes);
  assert.equal(a.ring.ringOffset,heap);
  const b=browserHost(options,{...pages,routingWidth:1},{},5);
  assert.equal(b.ring.ringSlots,1);
  assert.notEqual(b.providerKappa,a.providerKappa);
  assert.throws(()=>browserHost(options,pages,{ringOffset:heap-1},5));
  assert.throws(()=>browserHost(options,pages,{},2));
  assert.throws(()=>browserHost(options,{...pages,root:modelKappa},{},5));
  assert.throws(()=>{a.ring.slotBytes=1});
});
