import test from 'node:test';
import assert from 'node:assert/strict';
import {magnitude,lowerMagnitude} from '../prism/obligations/magnitude.mjs';
import {derive,arithmetic} from '../tools/quotient/lower.mjs';
import {identity} from '../src/prism/intent.mjs';

// Independent signed incidence implementation, including absent magnitudes.
const evaluate=(plan,x,w)=>lowerMagnitude(plan,{
  partition:()=>x.map(v=>[Math.abs(v),Math.sign(v)]),
  scatter:(p,{input})=>Array.from({length:input},(_,i)=>p.reduce((s,[m,sign],j)=>
    s+(m===i+1?sign*w[j]:0),0)),
  fold:terms=>terms.reduce((s,t,i)=>s+(i+1)*t,0)
});
const dot=(x,w)=>x.reduce((s,v,i)=>s+v*w[i],0);

test('signed supports preserve lane pairing, multiplicity, orientation and zero',()=>{
  const plan=magnitude({width:2,input:3,coefficient:3,bits:6});
  const values=Array.from({length:7},(_,i)=>i-3);
  const pairs=values.flatMap(x=>values.map(y=>[x,y]));
  for(const x of pairs)for(const w of pairs)assert.equal(evaluate(plan,x,w),dot(x,w));
});
test('IQ3 sums and final terms fit the admitted signed accumulator even for -128',()=>{
  const {plan}=derive();
  const {width,input,coefficient,bits}=plan.domain;
  for(const sign of [1,-1]){
    const x=Array(width).fill(-input),w=x.map(()=>sign*coefficient);
    assert.equal(evaluate(plan,x,w),-sign*plan.maxProduct);
    assert.equal(evaluate(plan,x,w),dot(x,w));
    const all=x.map((_,i)=>i%(2*input)-input);
    assert.equal(evaluate(plan,all,w),dot(all,w));
  }
  assert.throws(()=>magnitude({...plan.domain,bits:plan.maxProduct.toString(2).length}),/overflow/);
  assert.throws(()=>magnitude({...plan.domain,coefficient:0}),/domain/);
  assert.throws(()=>magnitude({...plan.domain,placement:bits}),/domain/);
});
test('coordinates are independent of weights and execution geometry',()=>{
  const {plan}=derive();
  const {steps,reads}=plan.graph.manifest;
  assert.equal(reads.length,1);
  assert.equal(reads[0].step,steps[1].step);
  assert(!steps[0].axes.includes(steps[2].axes[0]));
  const before=identity(plan);
  assert.notEqual(arithmetic(plan,1).entry,arithmetic(plan,2).entry);
  assert.equal(identity(plan),before);
  assert.throws(()=>arithmetic(structuredClone(plan),1),/Unbound/);
  steps[1].bound=[];
  assert.throws(()=>arithmetic(plan,1),/Unbound/);
});
