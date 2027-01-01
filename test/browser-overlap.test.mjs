import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {derive,dispatch,laneProgram} from '../tools/port-overlap/lower.mjs';
import {coordinates,overlap} from '../prism/obligations/overlap.mjs';
import {plan} from '../tools/critical/lower.mjs';
import {frontier} from '../src/prism/route-frontier.mjs';
import {joinCosts} from '../src/prism/join-cost.mjs';
import {payloadReady,payloadKappa} from '../src/prism/payload.mjs';
await payloadReady;
const peers=new Map(['lane.mjs','lanes.mjs'].map(name=>[
  new URL('../tools/pins/'+name+'?overlap-test',import.meta.url).href,laneProgram(name)]));
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  return peers.has(url)?{...r,source:peers.get(url)}:r;
}});
const saved=globalThis.self;
const actor=globalThis.self={};
const [worker,owner]=peers.keys();
let create;
try{
  await import(worker);
  create=(await import(owner)).verification;
}finally{
  hook.deregister();
  if(saved===undefined)delete globalThis.self;else globalThis.self=saved;
}
const transport=Function('frontier','joinCosts',dispatch().replace(/^import .*\n/,'').replace('export function transport','return function transport'))(frontier,joinCosts);

async function open(count,ports){
  const bytes=Uint8Array.from({length:count+1},(_,i)=>i);
  const keys=bytes.map((_,i)=>i);
  const key=i=>payloadKappa(bytes.subarray(i,i+1));
  const pending=[],lanes=[];
  const team=create(()=>{
    const lane={postMessage(packet){pending.push({lane,packet:structuredClone(packet)});},
      terminate(){this.closed=true;}};
    lanes.push(lane);
    return lane;
  });
  const deliver=async({lane,packet},change={})=>{
    let response;
    actor.postMessage=(answer,transfer)=>{response=structuredClone(answer,{transfer});};
    globalThis.self=actor;
    try{await actor.onmessage({data:packet});}
    finally{if(saved===undefined)delete globalThis.self;else globalThis.self=saved;}
    assert(response);
    const data={...response,...change};
    lane.onmessage({data});
    return data;
  };
  team.admit(ports+1);
  const batch=team.batch(ports+1);
  const shared=new Uint8Array(new SharedArrayBuffer(1));
  const seed=Array.from({length:ports+1},()=>batch(key(0),shared));
  for(const packet of pending.splice(0))await deliver(packet);
  await Promise.all(seed);
  assert.equal(team.available(),ports);
  const source={source:new Blob([bytes]),start:0,length:bytes.length,proofs:new Map(),
    capacity:count,retention:count,spare:0};
  const t=transport(()=>({prepare:true}),(_,i)=>key(i));
  const extend=()=>t.extend(source,Array.from(keys,()=>1),[0],1,new Map(),team);
  const spans=new Map([...keys.slice(1)].map(i=>[key(i),{relative:i}]));
  const consume=()=>Promise.all([...spans].map(([k,s])=>t.consume(source,k,s,1,team)));
  return {t,team,pending,lanes,source,spans,extend,deliver,consume};
}

test('independent leaf reads still join the verified publication barrier',()=>{
  const {work,slot}=derive();
  assert.equal(coordinates(work),slot);
  for(const name of ['check','acquire','match']){
    const graph=structuredClone(plan.manifest);
    graph.steps.find(s=>s.op===name).axes=[];
    assert.throws(()=>overlap(graph,x=>x));
  }
  assert.throws(()=>overlap(plan.manifest,()=>[]));
  assert.throws(()=>coordinates(structuredClone(work)));
});
test('the emitted port assignment reaches the counting bound without choosing a fixed queue depth',()=>{
  const slot=Function('index','ports',derive().slot);
  for(const size of [1,2,3,5,13]){
    const ports=Array.from({length:size},(_,i)=>i);
    for(const count of [size,size+1,size*size,101]){
      const loads=ports.map(()=>0);
      for(let i=0;i<count;i++)loads[slot(i,ports)]++;
      assert.equal(Math.max(...loads),Math.ceil(count/size));
      assert.equal(loads.reduce((n,x)=>n+x),count);
    }
  }
});
test('real verifier replies may reverse within one port and across ports',async()=>{
  for(const [count,width] of [[1,1],[2,1],[7,2],[5,3],[3,4]]){
    const {t,source,spans,team,extend,pending,consume,deliver}=await open(count,width);
    extend();
    assert.equal(pending.length,count);
    assert.equal(team.available(),Math.max(0,width-count));
    assert(t.match(source,spans));
    const result=consume();
    for(const item of pending.toReversed())await deliver(item);
    assert.deepEqual((await result).map(x=>x[0]),pending.map(x=>x.packet.relative));
    for(const [k,s] of spans)assert.equal(s.verified.verified,k);
    assert.equal(team.stats.overlapJobs,Math.max(0,count-width));
    assert.equal(team.stats.overlapBytes,team.stats.overlapJobs);
    assert.equal(team.stats.concurrentProofJobs,count);
    assert.equal(team.available(),width);
    assert.equal(t.stats.issuedBytes,t.stats.joinedBytes);
    assert.equal(t.pending,0);
  }
});
test('only disclosed, unproved jobs consume proof slots',async()=>{
  const {source,team,extend,pending,deliver,consume}=await open(6,2);
  source.proofs.set(2,true);
  source.proofs.set(4,true);
  extend();
  const result=consume();
  assert.deepEqual(pending.map(x=>x.packet.relative),[1,3,5,6]);
  for(const item of pending)await deliver(item);
  assert.deepEqual((await result).map(x=>x[0]),[1,2,3,4,5,6]);
  assert.equal(team.stats.overlapJobs,2);
});
test('partition is bounded by actual transport credit, port availability and source identity',async()=>{
  const {source,team}=await open(6,2);
  assert.throws(()=>team.partition(source.source,1,6,2,5));
  assert.throws(()=>team.partition(source.source,1,6,3,6));
  const next=team.partition(source.source,1,6,2,6);
  assert.throws(()=>next(source.source.slice(),1));
  assert.throws(()=>next(source.source,2));
  for(let i=0;i<6;i++)next(source.source,1);
  assert.throws(()=>next(source.source,1));
});
test('bad, duplicate or crossed receipts revoke every pending lease',async()=>{
  for(const change of [{relative:0},{id:-1},{buffer:new ArrayBuffer(0)},{payload:'invalid'},null]){
    const {team,extend,pending,deliver,consume,lanes}=await open(7,2);
    extend();
    const result=assert.rejects(consume());
    if(change)await deliver(pending[0],change);
    else{
      const data=await deliver(pending[0]);
      pending[0].lane.onmessage({data});
    }
    await result;
    assert(lanes.every(l=>l.closed));
    assert.throws(()=>team.batch(1));
  }
});
test('withdrawal waits for the last reply and leaves no transport debt',async()=>{
  const {t,team,extend,pending,deliver,source}=await open(5,1);
  extend();
  assert(!t.match({...source},new Map()));
  let done=false;
  const drain=t.withdraw().then(()=>done=true);
  for(const item of pending.slice(1))await deliver(item);
  assert.equal(done,false);
  assert.equal(team.available(),0);
  await deliver(pending[0]);
  await drain;
  assert.equal(team.available(),1);
  assert.equal(t.stats.joinedBytes,0);
  assert.equal(t.stats.withdrawnBytes,t.stats.issuedBytes);
});

test('two reads may suspend together while every verifier runs on its own complete leaf',async()=>{
  const {t,team,extend,consume,pending}=await open(6,1);
  extend();
  const result=consume();
  const waits=[];
  const original=Blob.prototype.arrayBuffer;
  const snapshot=globalThis.self;
  globalThis.self=actor;
  const replies=[];
  actor.postMessage=(data,transfer)=>replies.push(structuredClone(data,{transfer}));
  Blob.prototype.arrayBuffer=function(){
    const {promise,resolve}=Promise.withResolvers();
    waits.push(()=>resolve(original.call(this)));
    return promise;
  };
  try{
    const inFlight=pending.map(({packet})=>actor.onmessage({data:packet}));
    await Promise.resolve();
    assert.equal(waits.length,pending.length);
    assert.equal(replies.length,0);
    for(const resume of waits.toReversed())resume();
    await Promise.all(inFlight);
    assert.equal(replies.length,pending.length);
    for(const data of replies)pending[0].lane.onmessage({data});
    assert.deepEqual((await result).map(x=>x[0]),pending.map(x=>x.packet.relative));
    assert.equal(t.stats.joinedBytes,t.stats.issuedBytes);
    assert.equal(team.available(),1);
  }finally{
    Blob.prototype.arrayBuffer=original;
    if(snapshot===undefined)delete globalThis.self;else globalThis.self=snapshot;
  }
});
test('a receipt from a withdrawn selection cannot discharge the same coordinates again',async()=>{
  const {t,team,extend,consume,pending,deliver,lanes}=await open(3,1);
  extend();
  const drain=t.withdraw();
  const old=await deliver(pending[0]);
  for(const item of pending.slice(1))await deliver(item);
  await drain;
  const withdrawn=t.stats.withdrawnBytes;
  pending.length=0;
  extend();
  assert.notEqual(old.id,pending[0].packet.id);
  const rejected=assert.rejects(consume());
  lanes[0].onmessage({data:old});
  await rejected;
  assert(lanes[0].closed);
  assert.equal(t.stats.withdrawnBytes,withdrawn);
  assert.throws(()=>team.prepare('stale'));
});

test('a valid result on a different port revokes the outstanding group',async()=>{
  const {pending,extend,consume,lanes,deliver}=await open(5,2);
  extend();
  const rejected=assert.rejects(consume());
  const [a,b]=pending;
  assert.notEqual(a.lane,b.lane);
  await deliver({lane:b.lane,packet:a.packet});
  await rejected;
  assert(lanes.every(l=>l.closed));
});
test('a failed port drains the entire partition even if no consumer arrives',async()=>{
  const {t,team,extend,pending,lanes}=await open(5,2);
  extend();
  const release=t.withdraw();
  pending[0].lane.onmessageerror();
  await release;
  assert.equal(t.stats.issuedBytes,t.stats.withdrawnBytes);
  assert.equal(t.stats.joinedBytes,0);
  assert.equal(t.pending,0);
  assert(lanes.every(l=>l.closed));
  assert.throws(()=>team.batch(1),/lane failed/);
});
