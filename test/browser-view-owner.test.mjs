import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {laneProgram,dispatch} from '../tools/view-owner/lower.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
import {partition,outstanding} from '../tools/view-owner/observe.mjs';
await payloadReady;
const sources=new Map(['lane.mjs','lanes.mjs'].map(name=>
  [new URL('../tools/pins/'+name+'?view-owner',import.meta.url).href,laneProgram(name)]));
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  return sources.has(url)?{...r,source:sources.get(url)}:r;
}});
const [peer,owner]=sources.keys();
const port={};
globalThis.self=port;
const {verification}=await import(owner);
await import(peer);
hook.deregister();
const bytes=new Uint8Array([1,2,3,4,5,6]);
const source=new Blob([bytes]);
const stride=2,relative=2,key=payloadKappa(bytes.subarray(relative,relative+stride));
const job={source,relative,stride,id:1};
async function run(message){
  const replies=[];
  port.postMessage=(data,transfer)=>replies.push(structuredClone(data,{transfer}));
  await port.onmessage({data:structuredClone(message)});
  assert.equal(replies.length,1);
  return replies[0];
}
test('only the executing port projects the disclosed subrange',async t=>{
  const slice=t.mock.method(Blob.prototype,'slice');
  const read=t.mock.method(Blob.prototype,'arrayBuffer');
  const result=await run(job);
  assert.equal(result.payload,key);
  assert.equal(result.relative,relative);
  assert.deepEqual(new Uint8Array(result.buffer),bytes.subarray(2,4));
  assert.equal(slice.mock.callCount(),1);
  assert.equal(read.mock.callCount(),1);
  assert.deepEqual(slice.mock.calls[0].arguments,[relative,relative+stride]);
  assert.throws(()=>dispatch('changed'));
});
test('invalid coordinates cannot cause a partial read or publication',async t=>{
  const reader=t.mock.method(Blob.prototype,'arrayBuffer');
  for(const change of [{relative:1},{relative:-2},{relative:6},{stride:0},{stride:1.5},
    {relative:NaN},{stride:Infinity},{stride:7},{source:{size:6}}]){
    assert.match((await run({...job,...change})).error,/Invalid proof coordinate/);
  }
  assert.equal(reader.mock.callCount(),0);
});
async function allocate(){
  let packet,closed=false;
  const channel={postMessage(data){packet=structuredClone(data);},terminate(){closed=true;}};
  const team=verification(()=>channel);
  team.admit(2);
  const verify=team.batch(2);
  const view=new Uint8Array(new SharedArrayBuffer(bytes.length),relative,stride);
  view.set(bytes.subarray(2,4));
  const first=verify(key,view);
  channel.onmessage({data:await run(packet)});
  await first;
  await verify(key,view);
  assert.equal(team.available(),1);
  return {team,reply:async change=>{
    const response=await run(packet);
    channel.onmessage({data:{...response,...change}});
  },closed:()=>closed};
}
test('one granted peer resolves one pending read, then releases its lease',async()=>{
  const {team,reply}=await allocate();
  const pending=team.prepare(key,source,relative,stride);
  assert.equal(team.available(),0);
  assert.equal(team.prepare(key,source,relative,stride),undefined);
  await reply();
  assert.equal((await pending).verified,key);
  assert.equal(team.available(),1);
  assert.equal(team.stats.peerViews,1);
  assert.equal(team.stats.peerViewBytes,stride);
});
test('wrong address, coordinate, port sequence or extent invalidates the pending result',async()=>{
  for(const change of [{payload:payloadKappa(bytes)},{relative:0},{id:0},{buffer:new ArrayBuffer(1)}]){
    const {team,reply,closed}=await allocate();
    const pending=team.prepare(key,source,relative,stride);
    await reply(change);
    await assert.rejects(pending,/Invalid concurrent proof/);
    assert(closed());
    assert.equal(team.stats.peerViews,0);
    assert.throws(()=>team.prepare(key,source,relative,stride));
  }
});
test('ownership conserves views and bytes separately',()=>{
  const costs={peerViews:1,concurrentProofJobs:1,openedViews:3,joinedViews:2,
    peerViewBytes:8,concurrentProofBytes:8,openedBytes:32,joinedBytes:24,sharedProofJobs:1,proofJobs:3};
  assert.equal(partition(costs).ownerViewBytes,24);
  for(const field of ['peerViewBytes','peerViews','proofJobs'])
    assert.throws(()=>partition({...costs,[field]:costs[field]+1}));
});

async function frontier(team){
  const url=new URL('../tools/ready/transport.mjs?view-owner',import.meta.url);
  const h=registerHooks({load(path,ctx,next){
    const result=next(path,ctx);
    return path===url.href?{...result,source:dispatch()}:result;
  }});
  const {transport}=await import(url).finally(()=>h.deregister());
  const grant={source,length:source.size,start:0,capacity:stride,retention:1,proofs:new Map(),spare:0};
  const stage=transport(()=>({prepare:true}),()=>key,
    ()=>assert.fail('a delegated read reached the local reader'));
  stage.extend(grant,[1,1,0],[0],stride,new Set(),team);
  assert.equal(stage.pending,1);
  return {grant,stage};
}
test('a shared route reads once on the proof port and consumes the bound buffer',async t=>{
  const {team,reply}=await allocate();
  const slice=t.mock.method(Blob.prototype,'slice');
  const reader=t.mock.method(Blob.prototype,'arrayBuffer');
  const {grant,stage}=await frontier(team);
  assert.equal(slice.mock.callCount(),0);
  assert.equal(reader.mock.callCount(),0);
  const span={relative};
  assert(stage.match(grant,new Map([[key,span]])));
  assert(!stage.match({...grant},new Map([[key,span]])));
  const result=stage.consume(grant,key,span,stride);
  await reply();
  const view=await result;
  assert.equal(span.verified.verified,key);
  assert.equal(view.buffer,span.verified.buffer);
  assert.equal(reader.mock.callCount(),1);
  assert.equal(slice.mock.callCount(),1);
  assert.equal(stage.stats.joinedBytes,stride);
  assert.equal(stage.pending,0);
});
test('withdrawal drains the only ticket and late proof cannot publish or join',async()=>{
  const {team,reply}=await allocate();
  const {stage}=await frontier(team);
  const drained=stage.withdraw();
  assert.equal(stage.pending,0);
  assert.equal(team.available(),0);
  assert.equal(stage.stats.withdrawnBytes,0);
  await reply();
  await drained;
  assert.equal(stage.stats.withdrawnBytes,stride);
  assert.equal(stage.stats.joinedBytes,0);
  assert.equal(stage.stats.requestedViews,0);
  assert.equal(team.available(),1);
});

test('bounds cover every admissible intersection and both extrema are attainable',()=>{
  // Exhaust all partitions of a small finite domain. Each item can be
  // proved ahead, issued with or without a shared proof, or new with or without one.
  const observed=new Map();
  function enumerate(left,total=0,issued=0,ahead=0,shared=0,overlap=0){
    const key=JSON.stringify({total,issued,ahead,shared});
    if(!observed.has(key))observed.set(key,new Set());
    observed.get(key).add(overlap);
    if(!left)return;
    for(const [i,a,s] of [[1,1,0],[1,0,0],[1,0,1],[0,0,0],[0,0,1]])
      enumerate(left-1,total+1,issued+i,ahead+a,shared+s,overlap+(1-i)*s);
  }
  enumerate(5);
  for(const [key,counts] of observed){
    const {min,max}=outstanding(JSON.parse(key));
    assert.equal(min,Math.min(...counts));
    assert.equal(max,Math.max(...counts));
  }
  assert.throws(()=>outstanding({total:5,issued:2,ahead:2,shared:4}));
});
