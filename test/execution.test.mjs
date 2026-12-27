import test from 'node:test';
import assert from 'node:assert/strict';
import graph from '../prism/harness-model.json' with {type:'json'};
import { sequenceGrants } from '../src/prism/grant.mjs';
import { product } from '../src/prism/qwen.mjs';
import { address } from '../src/prism/admission.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { observeReply } from '../src/native/api.mjs';
import { Readable } from 'node:stream';

const begin = { choices:[{index:0,delta:{role:'assistant'},finish_reason:null}] };
const end = { choices:[{index:0,delta:{content:'private response'},finish_reason:'stop'}] };
const cost = { choices:[],usage:{prompt_tokens:37,completion_tokens:2,total_tokens:39,
  prompt_tokens_details:{cached_tokens:12}} };
const request = {messages:[{role:'user',content:'private input'}],max_tokens:8};

test('the guest confirms success after provider usage and leaves cancelled sequences uncomputed', () => {
  const reserve = sequenceGrants(product.root);
  const g = reserve(request, product.context);
  assert.equal(g.state, 'Stored');
  assert.throws(()=>g.finish('ok'),/Incomplete/);
  g.chunk(begin);
  assert.equal(g.state,'Delivered');
  assert.throws(()=>g.finish('ok'),/Incomplete/);
  g.chunk(end);
  assert.throws(()=>g.finish('ok'),/Incomplete/);
  g.chunk(cost);
  assert.equal(g.state,'Delivered');
  const {kappa,...receipt} = g.finish('ok');
  assert.equal(g.state,'Ready');
  assert.deepEqual(receipt.events,['admit','transfer','compute','release']);
  assert.deepEqual(receipt.usage,{prompt:37,cached:12,prefill:25,generated:2,remaining:6});
  assert.equal(address(receipt), kappa);
  assert.doesNotMatch(JSON.stringify(receipt),/private/);
  assert.throws(()=>g.finish('ok'),/already/);
  for (const outcome of ['cancelled','error']) for (const delivered of [false,true]) {
    const attempt = reserve(request,product.context);
    if (delivered) attempt.chunk(begin);
    const result = attempt.finish(outcome);
    assert.equal(result.outcome,outcome);
    assert.equal(result.events.includes('compute'),false);
    assert.equal(result.usage,null);
    assert.equal(attempt.state,'Ready');
  }
});

test('a browser grant with outstanding transfers invalidates its provider until reactivation',()=>{
  const bind = () => sequenceGrants(product.root,undefined,graph.facets.desiredState.execution.browserGraph);
  const reserve = bind();
  const settled = reserve(request,product.context,()=>({unconfirmed:0}));
  [begin,end,cost].forEach(settled.chunk);
  settled.finish('ok');
  const outstanding = reserve(request,product.context,()=>({unconfirmed:1}));
  outstanding.finish('cancelled');
  assert.throws(()=>reserve(request,product.context),/open in Cold/);
  const replacement=bind()(request,product.context,()=>({unconfirmed:0}));
  assert.equal(replacement.finish('cancelled').outcome,'cancelled');
});

test('incomplete or overdrawn streams fail closed and release their reservation',async t=>{
  const sdk = createTelemetry();
  t.after(()=>sdk.shutdown());
  const reserve = sequenceGrants(product.root);
  for (const list of [[begin,end], [begin,cost], [begin,end,{...cost,usage:{prompt_tokens:1,completion_tokens:9}}],
      [begin,end,cost,cost],[{error:{message:'failure'}}],[begin,end,cost,begin]]) {
    const grant = reserve(request,product.context);
    const exec = grant.observe(sdk.begin('gen_ai.chat'));
    const stream = Readable.from([...list.map(v=>'data: '+JSON.stringify(v)+'\n\n'),'data: [DONE]\n\n']);
    await assert.rejects(stream.pipe(observeReply(true,exec)).toArray());
    const receipt = exec.end('error');
    assert.equal(receipt.events.includes('compute'),false);
    assert.equal(exec.end('error'),receipt);
  }
  const g=reserve(request,product.context,()=>({unconfirmed:1}));
  const exec=g.observe(sdk.begin('gen_ai.chat'));
  [begin,end,cost].forEach(exec.chunk);
  assert.throws(()=>exec.confirm(),/Unconfirmed/);
  assert.throws(()=>exec.end(),/Unconfirmed/);
  assert.equal(g.receipt.outcome,'error');
  assert.equal(g.state,'Ready');
});

test('OTel records settlement without exporting private values or request addresses',async t=>{
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const grant=sequenceGrants(product.root)(request,product.context);
  const exec=grant.observe(sdk.begin('gen_ai.chat'));
  exec.chunk(begin);
  exec.chunk({choices:[{delta:{reasoning_content:'private reasoning'}}]});
  exec.chunk(end);
  exec.chunk(cost);
  const receipt=exec.end();
  const {spans:[span]}=await sdk.snapshot();
  assert.equal(span.attributes['vtensor.compute.prefill_tokens'],25);
  assert.equal(span.attributes['vtensor.compute.cached_tokens'],12);
  assert.deepEqual(span.events.filter(x=>x.name.startsWith('prism.')).map(x=>x.name.slice(6)),receipt.events);
  assert.deepEqual(span.events.map(x=>x.name),['prism.admit','prism.transfer','first_chunk',
    'first_generated_content','first_visible_content','prism.compute','prism.release']);
  assert.throws(()=>receipt.events.pop());
  assert.throws(()=>{receipt.usage.prompt=4;});
  assert.doesNotMatch(JSON.stringify(span),/blake3|private/);
});

test('a fully cached stream charges the new output and exports zero prefill',async t=>{
  const sdk = createTelemetry();
  t.after(()=>sdk.shutdown());
  const reserve = sequenceGrants(product.root);
  const tokens = cost.usage.prompt_tokens;
  const reply = {choices:[],usage:{...cost.usage,prompt_tokens_details:{cached_tokens:tokens}}};
  const grant = reserve(request,product.context);
  const exec = grant.observe(sdk.begin('gen_ai.chat'));
  const frames = [begin,end,reply].map(v=>'data: '+JSON.stringify(v)+'\n\n');
  await Readable.from([...frames,'data: [DONE]\n\n']).pipe(observeReply(true,exec)).toArray();
  const record = exec.end();
  const {spans:[span]} = await sdk.snapshot();
  assert.equal(record.usage.generated,cost.usage.completion_tokens);
  assert.equal(record.usage.remaining,request.max_tokens-record.usage.generated);
  assert.equal(span.attributes['vtensor.compute.prefill_tokens'],0);
  assert.equal(span.attributes['vtensor.compute.cached_tokens'],tokens);
  const invalid = reserve(request,product.context);
  invalid.chunk(end);
  reply.usage.prompt_tokens_details.cached_tokens++;
  assert.throws(()=>invalid.chunk(reply),/Invalid Qwen usage/);
  assert.equal(invalid.finish('error').usage,null);
});
