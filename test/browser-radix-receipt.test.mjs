import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {path} from '../tools/radix-support/admit.mjs';
import {agreement} from '../tools/radix-support/verify.mjs';
import {qualify} from '../tools/radix-support/review.mjs';
import {read} from '../tools/headers/verify.mjs';

test('withdrawal of a linked traversal or a changed state invalidates the operand proof',()=>{
  const record=read(path,'program'),trace=read(path,'linked'),sites=read(path,'inspection');
  assert.deepEqual(agreement(record,trace,sites),read(path,'owner'));
  const bad=structuredClone(trace);
  bad.rows.at(-1).state=null;
  assert.throws(()=>agreement(record,bad,sites));
  assert.throws(()=>agreement(record,trace,[sites[0],sites[0]]));
  assert.throws(()=>agreement({...record,key:'changed'},trace,sites));
});
test('the signed support review separates dynamic visits from ordered browser endpoints',async()=>{
  const {radixSupport:r}=await qualify(f=>JSON.parse(readFileSync(f)));
  assert.equal(r.eligible,!r.failed.length);
  assert.equal(r.eligible,r.selected===r.wasm);
  assert(Object.values(r.intervals.phases).every(x=>x.coveredUs>0&&x.otherUs>0));
  for(const v of Object.values(r.demand)){
    assert.equal(v.visited+v.omitted,v.original);
    assert.equal(v.visited-v.visitedZeros,v.nonzero);
  }
});
