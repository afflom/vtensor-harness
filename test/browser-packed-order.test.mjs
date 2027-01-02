import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {pullback} from '../prism/obligations/packed-order.mjs';
import {lower,prepare} from '../tools/packed-order/lower.mjs';
import {path} from '../tools/packed-order/admit.mjs';
import {read} from '../tools/headers/verify.mjs';
const {realize}=await import('../tools/packed-order/verify.mjs');

test('Packed maps require consistent aliases, within-word support and invariant bit and scale selection',()=>{
  const diff=(a,b)=>a&~b;
  const coordinates=[0,1,0,1].map((low,i)=>({address:{low,high:i},invariant:{shift:i>>1}}));
  const project=(points,order=[1,0])=>pullback(order,points,diff);
  assert.deepEqual(project(coordinates),{low:1,high:2});
  for(const edit of [
    p=>p[2].address.low=1,
    p=>p[3].address.high=4,
    p=>p[1].invariant.shift=1,
    p=>delete p[2].address.high,
    p=>p.pop()
  ]){
    const bad=structuredClone(coordinates);
    edit(bad);
    assert.throws(()=>project(bad));
  }
  assert.throws(()=>project(coordinates,[1,1]));
  assert.throws(()=>pullback([1,0],coordinates,()=>1));
});

test('The admitted packed decoder uses the original ordered sums and one prepared borrow',()=>{
  const {rows,span,proof}=lower();
  assert.equal(identity(rows),proof.rows);
  assert.equal(identity(span),proof.visitor);
  assert(!rows.includes('coordinates::weight'));
  assert(rows.includes('coordinates::activation'));
  assert(span.includes('visit_into'));
  assert.throws(()=>prepare(rows));
  const {owner,witness}=realize(path);
  assert.deepEqual(owner,read(path,'owner'));
  assert(witness.coverage.single>0&&witness.coverage.shared>0);
  for(const {name,fields,before,after} of proof.plans){
    assert.equal(after,Object.values(fields).reduce((a,b)=>a+b));
    assert(after<before);
    assert.equal(witness.sites.sites[name].stats.copies,0);
  }
});
