import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rankLaw,lowerRank} from '../tools/derive-rank.mjs';
import {rankKey,indexedRank,streamedRank} from '../src/prism/rank-kernel.mjs';
import {top,argmax} from '../src/prism/selection.mjs';
import {identity} from '../src/prism/intent.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {encodedArithmetic} from '../src/prism/transition.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import report from '../prism/rank.json' with {type:'json'};
import graph from '../prism/planes-trunk.json' with {type:'json'};
import trunk from '../prism/trunk.json' with {type:'json'};

test('the finite ranking law determines both target sources and rejects incompatible domains',async()=>{
  const {js,rust,key}=lowerRank();
  assert.equal(key,rankKey);
  assert.equal(key,identity(rankLaw));
  assert.equal(key,report.law);
  assert.equal(readFileSync('src/prism/rank-kernel.mjs','utf8'),js);
  assert.equal(readFileSync('prism/products/rank.rs','utf8'),rust);
  const inverse=lowerRank({...rankLaw,priority:['minimum','maximum']});
  assert.notEqual(inverse.key,key);
  const alternate=await import('data:text/javascript,'+encodeURIComponent(inverse.js));
  assert.deepEqual(alternate.indexedRank(Float32Array.of(1,-1,-1,0),2),Uint32Array.of(2,1));
  for(const edit of [{score:'binary64'},{ordinal:'signed'},{priority:[]},{priority:['maximum','reverse']}]){
    assert.throws(()=>lowerRank({...rankLaw,...edit}),/Incomplete/);
  }
});

test('expert and token selections borrow resident scores and preserve ties without scratch',()=>{
  const dot={take:()=>assert.fail('Unexpected materialization')};
  for(const x of [Float32Array.of(-0,0),Float32Array.of(0,-0,-1),
    Float32Array.of(2**-149,-(2**-149),2**-149),Float32Array.of(-1,2,3,3,-1)]){
    const before=x.slice();
    const order=Uint32Array.from(x.keys()).sort((i,j)=>x[j]-x[i]||i-j);
    const call={inputs:[x],length:1,dot};
    assert.deepEqual(argmax(call),order.slice(0,1));
    for(let length=1;length<=x.length;length++)
      assert.deepEqual(top({...call,length}),order.slice(0,length));
    assert.deepEqual(x,before);
  }
  for(const bad of [NaN,Infinity,-Infinity]){
    for(const n of [1,2])assert.throws(()=>indexedRank(Float32Array.of(0,1,bad),n),/Invalid/);
  }
  for(const bad of [0,-1,1.5,3])assert.throws(()=>indexedRank(Float32Array.of(1,2),bad),/Invalid/);
  assert.throws(()=>argmax({inputs:[Float32Array.of(1,2)],length:2}),/Invalid/);
});

test('a one-pass stream retains only demanded scores and invalidates its producer at release',()=>{
  const slab=new Uint32Array(4),out=slab.subarray(0,2),values=new Float32Array(slab.buffer,out.byteLength);
  const host={live:false,take(n){assert.equal(n,values.length);this.live=true;return values;},
    give(v){assert.equal(v,values);this.live=false;}};
  let escaped;
  const enumerate=consume=>{
    escaped=consume;
    consume(0xffffffff,4);consume(15,2);consume(0x80000000,3);consume(1,3);
  };
  for(const order of ['rank','causal']){
    streamedRank(out,values.length,enumerate,host,order);
    const ids=order==='rank'?[0xffffffff,1]:[1,0xffffffff];
    assert.deepEqual([...out.slice(0,values.length)],ids);
    assert.ok(!host.live);
    assert.throws(()=>escaped(2,5),/Invalid/);
  }
  assert.throws(()=>streamedRank(slab,2,enumerate,host,'rank'),/Invalid/);
  assert.throws(()=>streamedRank(out,2,f=>f(0,1),host,'rank'),/Invalid/);
  assert.throws(()=>streamedRank(out,2,f=>f(2**32,1),host,'rank'),/Invalid/);
  assert.throws(()=>streamedRank(out,2,f=>f(0,Math.PI),host,'rank'),/Invalid/);
  assert.throws(()=>streamedRank(out,2,()=>{throw Error('closed');},host,'rank'),/closed/);
  assert.ok(!host.live);
});

test('all routed stages and readouts agree with independently observed native decisions',()=>{
  const {expert,slot,layers,predictions,compression,attention}=trunk.parameters;
  const {steps}=graph;
  const count=(layers-predictions)*steps.length;
  const {groups,graph:g}=report;
  assert.equal(g.runtime,runtime);
  assert.equal(g.provider,identity({runtime,arithmetic:encodedArithmetic,wasm:graph.wasm,
    activation:graph.activation,rowImplementation}));
  assert.equal(g.binding,graph.binding);
  assert.equal(g.proof,identity(graph));
  assert.deepEqual(g.steps,steps.map((s,i)=>({token:s.token,key:s.successor,scores:s.scores,
    observations:(i+1)*2*(layers-predictions)})));
  assert.deepEqual(groups.expert,{rows:count,scores:count*expert,winners:count*slot});
  assert.deepEqual(groups.token,{rows:steps.length,winners:steps.length,
    scores:graph.comparisons.reduce((n,s)=>n+s.logits,0)});
  const pools=Array.from(new Set(compression.filter(Boolean)),width=>attention.top/width);
  assert.equal(groups.pool.winners,pools.reduce((a,b)=>a+b,0));
  assert.equal(report.streamedScratchPeak,Math.max(slot,groups.tie.rows,...pools)*Float32Array.BYTES_PER_ELEMENT);
  assert.equal(report.native,report.wasm);
  assert.equal(report.native,Object.values(groups).reduce((n,v)=>n+v.rows,0));
});
