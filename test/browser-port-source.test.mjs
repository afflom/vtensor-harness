import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {laneProgram,compile,plan} from '../tools/port-source/lower.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
await payloadReady;

const payload=Uint8Array.of(1,2,3,4,5,6);
const stride=2;
const key=i=>payloadKappa(payload.subarray(i,i+stride));
let serial=0;
async function open(t){
  const programs=new Map(['lane.mjs','lanes.mjs'].map(k=>
    [new URL('../tools/pins/'+k+'?binding='+serial++,import.meta.url).href,laneProgram(k)]));
  const hook=registerHooks({load(url,ctx,next){
    const r=next(url,ctx);
    return programs.has(url)?{...r,source:programs.get(url)}:r;
  }});
  const port={},saved=globalThis.self;
  globalThis.self=port;
  t.after(()=>{if(saved===undefined)delete globalThis.self;else globalThis.self=saved;});
  const [worker,owner]=programs.keys();
  let team;
  const messages=[];
  let reply;
  port.postMessage=(data,transfer)=>{reply=structuredClone(data,{transfer});};
  const lane={postMessage(packet){messages.push(structuredClone(packet));},terminate(){lane.closed=true;}};
  try{
    await import(worker);
    team=(await import(owner)).verification(()=>lane);
  }finally{hook.deregister();}
  async function deliver(change={}){
    reply=undefined;
    await port.onmessage({data:{...messages.at(-1),...change}});
    assert(reply);
    return reply;
  }
  const respond=data=>lane.onmessage({data});
  team.admit(2);
  const verify=team.batch(2);
  const shared=new Uint8Array(new SharedArrayBuffer(stride));
  shared.set(payload.subarray(0,stride));
  const first=verify(key(0),shared);
  respond(await deliver());
  await first;await verify(key(0),shared);
  return {team,lane,messages,deliver,respond};
}
test('binding varies only on port and immutable generation, proof varies per request',()=>{
  const {steps}=plan.manifest;
  assert.deepEqual(steps[0].axes,steps[1].axes.slice(0,-1));
  assert.throws(()=>compile('unbound',laneProgram('lanes.mjs')));
});
test('reuse only the acknowledged source, never the bytes, proof or coordinate',async t=>{
  const {team,messages,deliver,respond}=await open(t);
  const a=new Blob([payload]),b=new Blob([payload]);
  const reads=t.mock.method(Blob.prototype,'arrayBuffer');
  for(const [source,off,repeat] of [[a,0,false],[a,2,true],[a,0,true],[b,4,false],[a,2,false]]){
    const flight=team.prepare(key(off),source,off,stride,repeat);
    const packet=messages.at(-1);
    assert.equal('source' in packet,!repeat);
    assert.equal(packet.epoch===packet.id,!repeat);
    assert.equal(team.available(),0);
    assert.equal(team.prepare(key(0),b,0,stride),undefined);
    respond(await deliver());
    const result=await flight;
    assert.equal(result.verified,key(off));
    assert.deepEqual(new Uint8Array(result.buffer),payload.subarray(off,off+stride));
  }
  assert.equal(reads.mock.callCount(),team.stats.peerViews);
  assert.equal(team.stats.sourceJoins,2);
  assert.equal(team.stats.sourceBinds,3);
});
for(const field of ['epoch','relative','id','payload']){
  test('a changed '+field+' cannot publish or authorize another binding',async t=>{
    const {team,deliver,respond,lane}=await open(t);
    const source=new Blob([payload]);
    const task=team.prepare(key(0),source,0,stride);
    const receipt=await deliver();
    respond({...receipt,[field]:field==='payload'?key(2):receipt[field]+1});
    await assert.rejects(task,/Invalid concurrent proof/);
    assert.equal(lane.closed,true);
    assert.equal(team.stats.sourceBinds,0);
    assert.throws(()=>team.prepare(key(0),source,0,stride),/Invalid concurrent proof/);
  });
}
test('revoked generation cannot read from an intervening handle',async t=>{
  const {team,deliver,respond,messages}=await open(t);
  for(const source of [new Blob([payload]),new Blob([payload])]){
    const first=team.prepare(key(0),source,0,stride);
    respond(await deliver());
    await first;
  }
  const read=t.mock.method(Blob.prototype,'arrayBuffer');
  const packet=messages.at(-1);
  const stale=await deliver({source:undefined,id:packet.id+1,epoch:messages.at(-2).epoch});
  assert.match(stale.error,/Stale proof binding/);
  assert.equal(read.mock.callCount(),0);
});
test('withdrawal during a range read cannot commit a late binding',async t=>{
  const {team,deliver,respond}=await open(t);
  const flight=team.prepare(key(0),new Blob([payload]),0,stride);
  const pending=deliver();
  team.stop(Error('withdrawn'));
  await assert.rejects(flight,/withdrawn/);
  respond(await pending);
  assert.equal(team.stats.peerViews,0);
  assert.equal(team.stats.sourceBinds,0);
});
