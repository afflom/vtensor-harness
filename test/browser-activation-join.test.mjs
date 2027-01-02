import test from 'node:test';
import assert from 'node:assert/strict';
import {propose} from '../prism/obligations/proposal.mjs';
import {barrier} from '../tools/cover/barrier.mjs';
import {contract} from '../tools/activation-join/policy.mjs';
import {read} from '../tools/headers/verify.mjs';
import {path} from '../tools/activation-join/admit.mjs';
const {verify,launches}=await import('../tools/activation-join/verify.mjs');
const {compile,compose}=await import('../tools/activation-join/site.mjs');
const {reconcile}=await import('../tools/activation-join/price.mjs');

test('Coordinates can prepare a reader without conferring authority to reduce',()=>{
  const request=read(path,'proposal');
  const {model}=propose(request,contract);
  assert.equal(model.modelKappa,read(path,'admission').validation.modelKappa);
  const {steps}=model.facets.desiredState.proposal.manifest;
  const step=op=>steps.find(s=>s.operation===op);
  assert(step('settle').inputs.includes(step('partition').results[0]));
  assert(step('settle').inputs.includes(step('prepare').results[0]));
  assert(!step('prepare').inputs.includes(step('partition').results[0]));
  request.expressions.values[1]='reader';
  assert.throws(()=>propose(request,contract));
});

test('Only disjoint uses of the immutable predecessor may compose',()=>{
  const a={name:'x',before:'ab',after:'cde'},b={name:'x',before:'cde',after:'e'};
  const src={x:'abcde'};
  assert.deepEqual(compose(src,[a,b]).compiled,{x:'cdee'});
  assert.deepEqual(compose(src,[b,a]).compiled,{x:'cdee'});
  assert.throws(()=>compose(src,[a,{...b,before:'bc'}]),/Overlapping/);
  assert.throws(()=>compose({x:'abab'},[a]),/Unresolved/);
  assert.throws(()=>compose(src,[{...b,before:'missing'}]),/Unresolved/);
});

test('The final frame does not authorize inference until its receiver has settled',()=>{
  const {coordinates}=read('prism/cover','cover').binding;
  const bits=Uint8Array.BYTES_PER_ELEMENT*8;
  const pending=barrier(coordinates,bits);
  for(let i=1;i<coordinates;i++)pending.issued(i);
  pending.issued(coordinates-1);
  assert.throws(()=>pending.received(false));
  pending.issued(0);
  assert.throws(()=>pending.require());
  assert.throws(()=>pending.received(true));
  assert.throws(()=>pending.require());
  const complete=barrier(coordinates,bits);
  for(let i=0;i<coordinates;i++)complete.issued(i);
  complete.received(false);
  complete.require();
  assert.throws(()=>complete.received(false));
});

test('The verified receiver partition cannot be shifted between owners or counted twice',async()=>{
  const {binding}=await compile();
  assert.deepEqual(binding,read(path,'owner'));
  const key=launches.find(k=>k.includes('-candidate-prefill'));
  const row=read(path,key);
  const run=r=>reconcile(r,'candidate','prefill',binding);
  run(row);
  assert.throws(()=>run({...row,joint:0}));
  assert.throws(()=>run({...row,joint:row.joint+1,preflight:row.preflight-1}));
  assert.throws(()=>run({...row,verificationBytes:row.verificationBytes-binding.coverBytes}));
  assert.throws(()=>run({...row,counters:{...row.counters,operandDrains:0}}));
  assert.throws(()=>run({...row,scores:[]}));
});
