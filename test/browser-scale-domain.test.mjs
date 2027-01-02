import test from 'node:test';
import assert from 'node:assert/strict';
import {factor} from '../prism/obligations/scale-domain.mjs';
import {coordinates} from '../tools/interleave/lower.mjs';
import {derive,lower,prepare} from '../tools/scale-domain/lower.mjs';
import {classify} from '../tools/scale-domain/cost.mjs';
import {path} from '../tools/scale-domain/admit.mjs';
import {read} from '../tools/headers/verify.mjs';

const relation=coordinates(),{domain}=derive();
const difference=(left,right)=>left&~right;
test('Every natural coefficient and activation lands on its original scale and ordered sum',()=>{
  const {symbolic,bounds}=factor(relation,domain,difference);
  for(const [i,lane] of symbolic.entries())for(const [w,x,s] of lane){
    assert.equal(w,x);
    assert.equal(w%relation.words,i);
    assert.equal(s,Math.floor(w/relation.bytes));
  }
  assert.deepEqual(symbolic.flat().map(([i])=>i).sort((a,b)=>a-b),
    Array.from({length:domain.group},(_,i)=>i));
  const extrema=n=>[-n,n-1];
  for(const c of extrema(domain.code))for(const x of extrema(domain.activation)){
    for(const s of extrema(domain.scale)){
      const p=c*x,combined=p+p;
      assert(Math.abs(combined)<=bounds.pair);
      assert(Math.abs((combined+combined)*s)<=bounds.scaled);
      assert(Math.abs(p*s*domain.lanes/relation.words)<=bounds.total);
    }
  }
});
test('Reduction rejects scale permutations, missing support and overflow before lowering',()=>{
  const order=[...relation.order];
  [order[0],order[1]]=[order[1],order[0]];
  assert.throws(()=>factor({...relation,order},domain,difference));
  assert.throws(()=>factor(relation,domain,()=>1));
  assert.throws(()=>factor(relation,{...domain,code:domain.activation},difference));
  assert.throws(()=>factor(relation,{...domain,lanes:domain.lanes*2**16},difference));
  assert.throws(()=>prepare(lower().rows));
});
test('Linked charges bind source products separately from the scaled reduction',async()=>{
  const {realize}=await import('../tools/scale-domain/verify.mjs');
  const {owner,witness:w}=realize(path);
  assert.deepEqual(owner,read(path,'owner'));
  assert.deepEqual(w.proof,lower().proof);
  assert(w.coverage.single>0&&w.coverage.shared>0);
  const [before,after]=w.cost.work;
  assert.equal(before.terms,after.terms);
  assert.equal(after.wordMul*relation.words,after.terms);
  assert.equal(after.dots*domain.lanes,after.terms*w.proof.law.scaledDots);
  for(const k of ['wordMul','dot']){
    const meter=structuredClone(w.meter);
    meter.visits[0][1][0][k]++;
    assert.throws(()=>classify(w.execution,w.sites,meter,w.proof.law));
  }
});

test('A width price requires the same operand, ordered output and both traversal orders',async()=>{
  const {eligible,select}=await import('../tools/scale-domain/selection.mjs');
  const chosen=pair=>eligible(pair).map(p=>p.eligible);
  assert.deepEqual(chosen([[3,4],[2,2]]),[false,true]);
  assert.deepEqual(chosen([[2,3],[3,2]]),[false,false]);
  assert.deepEqual(chosen([[2,2],[2,2]]),[false,false]);
  assert.throws(()=>chosen([[2],[1]]));
  assert.throws(()=>chosen([[NaN,1],[2,1]]));
  const ref=read(path,'rows'),sample=read(path,'widths');
  const {domain,summary}=select(ref,sample);
  assert.equal(domain,ref.records.reduce((n,r)=>n+r.widths.length,0));
  assert.equal(domain,Object.values(summary).flatMap(Object.values).reduce((a,b)=>a+b));
  const changed=structuredClone(sample);
  changed.records[0].groups.pop();
  assert.throws(()=>select(ref,changed));
  sample.records[0].groups[0].digest='0'.repeat(64);
  assert.throws(()=>select(ref,sample));
});
