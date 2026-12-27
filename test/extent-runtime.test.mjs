import test from 'node:test';
import assert from 'node:assert/strict';
import control from '../prism/browser-frames.json' with {type:'json'};
import indexed from '../prism/extent-frames.json' with {type:'json'};
import flow from '../prism/extent-flow.json' with {type:'json'};
import {request} from '../tools/extent-contract.mjs';

test('the sustained trial binds both worker identities, the trace and the standard placement source',()=>{
  assert.ok(flow.verification.verified);
  assert.deepEqual(flow.verification.contradictions,[]);
  assert.equal(flow.checkpoint.credits,request.initialCredits);
  assert.deepEqual(flow.checkpoint.steps.map(({id,payloadKappa,requires})=>
    ({id,payloadKappa,requires})),request.steps);
});

test('placement planning falls over the common prefix with unchanged cumulative read demand',()=>{
  assert.equal(control.settlement,undefined);
  assert.notEqual(control.application,indexed.application);
  assert.deepEqual(control.request,indexed.request);
  assert.equal(indexed.request.cache_prompt,false);
  const end=control.samples.length;
  const prefix=indexed.samples.slice(0,end);
  const profile=sample=>sample.map(({length,bytes,finish})=>({length,bytes,finish}));
  assert.deepEqual(profile(prefix),profile(control.samples));
  assert.ok(prefix.at(-1).planMicros<control.samples.at(-1).planMicros);
  assert.ok(prefix.at(-1).ms<control.samples.at(-1).ms);
  const {usage,firstMs,totalMs,text,kappa}=indexed.settlement;
  assert.ok(firstMs>0 && totalMs>firstMs);
  assert.ok(usage.generated>0 && usage.prefill>0);
  assert.equal(usage.cached,0);
  assert.equal(usage.prefill,usage.prompt);
  assert.match(kappa,/^blake3:[0-9a-f]{64}$/);
  assert.equal(indexed.samples.at(-1).length,text.length);
  assert.deepEqual(indexed.samples.flatMap(s=>s.finish?[s.finish]:[]),['stop']);
  for (const [i,s] of indexed.samples.entries()) for(const key of ['ms','bytes','planMicros','length'])
    assert.ok(Number.isSafeInteger(s[key]) && s[key]>=(indexed.samples[i-1]?.[key]??0));
});
