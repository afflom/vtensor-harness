import test from 'node:test';
import assert from 'node:assert/strict';
import {derive,dispatch,laneProgram} from '../tools/proof-grant/lower.mjs';
import {witness} from '../tools/proof-grant/observe.mjs';
import {lowerGrant} from '../prism/obligations/proof-grant.mjs';
import {frontier} from '../src/prism/route-frontier.mjs';
import {joinCosts} from '../src/prism/join-cost.mjs';
import {laneProgram as released} from '../tools/settle/lower.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
await payloadReady;

const compile=Function('frontier','joinCosts',dispatch().replace(/^import .*\n/,'')
  .replace('export function transport','return function transport'));

test('proof grants bind the verified leaf cut to the existing physical port ABI',()=>{
  const {grant,options}=derive();
  assert(witness().cases>0);
  assert.deepEqual(options.filter(x=>x.needsPort).map(x=>x.mode),['prove']);
  assert.throws(()=>lowerGrant(structuredClone(grant),['n','p','s']));
  grant.manifest.outputs.reverse();
  assert.throws(()=>lowerGrant(grant,['n','p','s']));
  for(const name of ['lanes.mjs','lane.mjs'])assert.equal(laneProgram(name),released(name));
});

// The route, owner, grant and price observations use the generated
// transport. Hold messages until the test explicitly returns each lease.
function setup({spare=0,ports=2,retention=3}={}){
  const bytes=Uint8Array.of(1,2,3);
  const keys=Array.from(bytes,(_,i)=>payloadKappa(bytes.subarray(i,i+1)));
  const make=()=>({source:new Blob([bytes]),length:bytes.length,capacity:bytes.length,start:0,
    proofs:new Map(),retention,spare});
  const source=make(),next=make(),sources=new Map([['a',source],['b',next]]);
  const group={units:bytes.length,consumers:sources.size,views:new Map()};
  for(const [index,tensor] of [...sources.keys()].entries())
    group.views.set(index,{index,tensor,group,base:0,stride:1});
  const pending=new Map();
  const team={
    available:()=>ports-pending.size,
    prepare(key,blob,i,stride){
      assert.equal(key,keys[i]);
      assert.equal(blob,next.source);
      assert.equal(stride,1);
      assert(!pending.has(key)&&team.available()>0);
      const ticket=Promise.withResolvers();
      pending.set(key,({verified=key}={})=>{
        assert(pending.delete(key));
        ticket.resolve({verified,buffer:bytes.slice(i,i+1).buffer});
      });
      return ticket.promise;
    }
  };
  const t=compile(frontier,joinCosts)(()=>({prepare:true}),(_,i)=>keys[i]);
  const route=Array(bytes.length).fill(1),offsets=bytes.map((_,i)=>i);
  const extend=()=>t.extend(source,route,[...offsets],1,new Map(),team,group.views.get(0),sources);
  const join=()=>t.extend(next,undefined,[...offsets.slice(0,retention)],1,new Map(),team);
  const spans=new Map(keys.slice(0,retention).map((key,relative)=>[key,{relative}]));
  const consume=()=>Promise.all([...spans].map(([key,span])=>t.consume(next,key,span,1,team)));
  async function request(){
    // Observe the two other legal cuts once on demanded work, with
    // publication against the exact same source, order and stride.
    extend();
    assert(t.match(next,spans));
    await consume();
    join();
    extend();
    assert.equal(t.pending,0);
    join();
    extend();
  }
  return {t,team,keys,source,next,sources,spans,pending,extend,request,join,consume};
}
test('full CPU allocation keeps physical verification eligible until its owner releases',async()=>{
  for(const spare of [0,1,2,3]){
    const {request,pending,t,next,source,spans,consume,join,team}=setup({spare});
    await request();
    assert.equal(t.stats.siblingProofJobs,2);
    assert.equal(t.stats.exposedProofJobs,Math.max(0,2-spare));
    assert.equal(team.available(),0);
    assert(!t.match(source,spans));
    assert(t.match(next,spans));
    const results=consume();
    for(const done of [...pending.values()].reverse())done();
    assert.deepEqual((await results).map(x=>x[0]),[1,2,3]);
    join();
    assert.equal(t.stats.proveJoins,1);
    assert.equal(t.stats.issuedBytes,t.stats.joinedBytes);
    assert.equal(team.available(),2);
  }
});
test('only unverified leaves inside the next grant can own an idle port',async()=>{
  const {request,next,pending,t,keys,team}=setup({retention:2});
  next.proofs.set(0,keys[0]);
  await request();
  assert.deepEqual([...pending.keys()],[keys[1]]);
  const withdrawn=t.withdraw();
  assert.equal(team.available(),1);
  pending.get(keys[1])();
  await withdrawn;
  assert.equal(team.available(),2);
  assert.equal(t.stats.withdrawnBytes,2);
  assert.equal(t.stats.proveJoins,0);
});
test('missing, mismatched and busy owners cannot enter a proof grant',async()=>{
  const {extend,sources,next,t}=setup();
  sources.delete('b');
  extend();
  assert.equal(t.pending,0);
  sources.set('b',{...next,start:1});
  assert.throws(extend,/Incompatible projection grant/);
  for(const ports of [0,1]){
    const scope=setup({ports});
    if(ports)scope.keys.forEach((k,i)=>scope.next.proofs.set(i,k));
    await scope.request();
    assert.equal(scope.pending.size,0);
    assert.equal(scope.t.stats.siblingProofJobs,0);
    await scope.t.withdraw();
  }
});
test('a changed proof cannot authorize its span',async()=>{
  const {request,pending,keys,spans,consume}=setup({ports:1});
  await request();
  const result=consume();
  pending.get(keys[0])({verified:keys[1]});
  await assert.rejects(result,/Unbound proof result/);
  assert.equal(spans.get(keys[0]).verified,undefined);
});
test('equal bytes and coordinates in a new source grant cannot claim an earlier receipt',async()=>{
  const {request,next,pending,keys,spans,t,team}=setup({ports:1});
  await request();
  const replacement={...next,proofs:new Map()};
  assert.equal(replacement.source,next.source);
  assert.equal(t.match(replacement,spans),false);
  await assert.rejects(t.consume(replacement,keys[0],spans.get(keys[0]),1,team),/Unbound transport receipt/);
  const drained=t.withdraw();
  assert.equal(team.available(),0);
  pending.get(keys[0])();
  await drained;
  assert.equal(team.available(),1);
  assert(!spans.get(keys[0]).verified);
  assert.equal(t.stats.withdrawnBytes,t.stats.issuedBytes-t.stats.joinedBytes);
});
