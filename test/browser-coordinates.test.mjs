import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lower,coordinates} from '../tools/interleave/lower.mjs';
import {check} from '../tools/interleave/check.mjs';

const raw=readFileSync('prism/products/rows.rs','utf8');
test('one permutation preserves every ordered reduction lane and all basis products',()=>{
  const {order,bytes,words}=coordinates();
  assert.equal(order.length,bytes);
  for(let i=0;i<bytes;i++)for(let j=0;j<bytes;j++){
    const actual=Array(words).fill(0);
    order.forEach((id,k)=>{actual[Math.floor(k/2)]+=Number(id===i&&id===j);});
    assert.deepEqual(actual,Array.from({length:words},(_,k)=>Number(i===j&&i%words===k)));
  }
  const {proof}=lower(raw);
  assert.deepEqual(proof.relation,coordinates());
  assert.notEqual(proof.input,proof.output);
});
test('disagreeing coordinates and ambiguous producers refuse lowering',()=>{
  for(const changed of [raw.replace('b[0], b[8]','b[8], b[0]'),
    raw.replace('(i % 2) * SUMS','(i % 2) + SUMS'),raw+raw]){
    assert.notEqual(changed,raw);
    assert.throws(()=>lower(changed));
  }
});
test('the browser SIMD128 block programs agree after every ordered update',async()=>{
  assert(await check()>0);
});

test('measured representation costs can change without authorizing different operands',async()=>{
  const {compare}=await import('../tools/interleave/compare.mjs');
  const read=name=>JSON.parse(readFileSync('prism/interleave/'+name+'.json'));
  const control=read('control'),candidate=read('lifecycle'),samples=read('orders');
  const result=compare(control,candidate,samples);
  assert.equal(result.candidate.module,candidate.wasmSha256);
  const other=structuredClone(samples);
  other[0].transportPeakBytes++;
  assert.doesNotThrow(()=>compare(control,candidate,other));
  for(const mutation of [
    row=>row.operands=control.runs.repeat.operands,
    row=>row.scores[0][0]++,
    row=>row.firstReadBytes++,
    row=>row.pins.operandDrains++,
    row=>row.unconfirmed++,
    row=>row.module=control.wasmSha256,
  ]){
    const copy=structuredClone(samples);
    mutation(copy[0]);
    assert.throws(()=>compare(control,candidate,copy));
  }
});
