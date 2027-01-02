import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {worker,team,ingress,plan} from '../tools/destination/lower.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';

const host=new URL('../tools/pins/',import.meta.url);
const modules=new Map([['lane',worker()],['lanes',team()],['ingress',ingress()]]
  .map(([name,text])=>[new URL(name+'.mjs?destination',host).href,text]));
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  return modules.has(url)?{...r,source:modules.get(url)}:r;
}});
const port={};
globalThis.self=port;
const [,owner,placement]=await Promise.all([...modules.keys()].map(url=>import(url))).finally(()=>hook.deregister());
await payloadReady;
const data=Uint8Array.of(1,9,3,5),key=payloadKappa(data),stride=data.length;
const source=new Blob([data,data]);
function hostGrant(){
  const bytes=new Uint8Array(new SharedArrayBuffer(stride*3)).fill(255);
  const costs={operandReservedBytes:0,operandPlacedBytes:0,operandPlaceMicros:0,
    operandAbandonedBytes:0,operandCommittedBytes:0,operandEarlyBytes:0};
  const grant=placement.ingress({
    prepare:()=>[stride],heap:()=>bytes,
    claim(size,quote,remove,ptr){
      const offer={bytes:size,pinned:true,block:{ptr}};
      offer.block.offer=offer;
      return offer;
    },discard(offer){offer.pinned=false;}
  },costs);
  grant.reserve(new Set([key]),stride);
  return {grant,bytes,costs};
}
async function execute(packet){
  let received;
  port.postMessage=(data,transfer)=>{received=structuredClone(data,{transfer});};
  await port.onmessage({data:structuredClone(packet)});
  return received;
}
async function ports(count){
  const lanes=[];
  const pool=owner.verification(()=>{
    const lane={postMessage(msg){this.packet=structuredClone(msg);},terminate(){this.closed=true;}};
    lanes.push(lane);
    return lane;
  });
  pool.admit(count+1);
  const batch=pool.batch(count+1);
  const verified=Array.from({length:count},()=>batch(key,data));
  for(const lane of lanes)lane.onmessage({data:await execute(lane.packet)});
  await Promise.all(verified);
  return {pool,lanes};
}
test('reservation requires an unissued unwitnessed leaf, free port and current grant',()=>{
  const eligible=Function('return '+plan.expression)();
  const flags=[true,false];
  for(const issued of flags)for(const proof of flags)for(const port of flags)for(const reserved of flags)
    assert.equal(eligible(issued,proof,port,reserved),!issued&&!proof&&port&&reserved);
});
test('the numerical heap receives one range and only the receipt returns',async()=>{
  const {pool,lanes:[lane]}=await ports(1);
  const {grant,bytes,costs}=hostGrant();
  const p=pool.prepare(key,source,stride,stride,true,{issued:false,witnessed:false,place:grant.place});
  assert.throws(()=>grant.place.lend(key,stride));
  const reply=await execute(lane.packet);
  assert.equal(reply.buffer,undefined);
  assert.equal(reply.offset,stride);
  assert.deepEqual(bytes.slice(stride,2*stride),data);
  assert(bytes.slice(0,stride).every(x=>x===255)&&bytes.slice(2*stride).every(x=>x===255));
  assert.equal(costs.operandCommittedBytes,0);
  lane.onmessage({data:reply});
  const r=await p;
  const placed=grant.place(key,r.target,r);
  assert.throws(()=>grant.place(key,r.target,r));
  const {ptr}=grant.install(placed,1,()=>{},key);
  assert.equal(ptr,stride);
  grant.complete();
  assert.equal(costs.operandPlacedBytes,stride);
  assert.equal(costs.operandCommittedBytes,stride);
  assert.equal(pool.stats.destinationJobs,1);
  const early=pool.prepare(key,source,0,stride);
  assert.equal(lane.packet.target,undefined);
  lane.onmessage({data:await execute(lane.packet)});
  assert.deepEqual(new Uint8Array((await early).buffer),data);
  assert.equal(pool.stats.destinationJobs,1);
});
test('a failed proof cannot retire another peer still writing its private range',async()=>{
  const {pool,lanes:[a,b]}=await ports(2);
  const grants=[hostGrant(),hostGrant()];
  const promises=grants.map(({grant})=>pool.prepare(key,source,0,stride,true,{issued:false,witnessed:false,place:grant.place}));
  const settled=Promise.allSettled(promises);
  a.onmessage({data:{...await execute(a.packet),offset:0}});
  assert(a.closed&&!b.closed);
  assert.equal(pool.stats.destinationJobs,0);
  b.onmessage({data:await execute(b.packet)});
  assert(b.closed);
  assert((await settled).every(x=>x.status==='rejected'));
  for(const {grant,costs} of grants){
    grant.finish();
    assert.equal(costs.operandAbandonedBytes,stride);
    assert.equal(costs.operandCommittedBytes,0);
  }
});
test('a forged terminal receipt cannot publish a target',async()=>{
  for(const mutation of [{size:0},{relative:1},{id:0},{copy:-1},{payload:'bad'},{buffer:new ArrayBuffer(stride)}]){
    const {pool,lanes:[lane]}=await ports(1);
    const {grant,costs}=hostGrant();
    const p=pool.prepare(key,source,0,stride,true,{issued:false,witnessed:false,place:grant.place});
    lane.onmessage({data:{...await execute(lane.packet),...mutation}});
    await assert.rejects(p,/Invalid concurrent proof/);
    grant.finish();
    assert.equal(pool.stats.destinationBytes,0);
    assert.equal(costs.operandCommittedBytes,0);
  }
});
test('the digest covers the actual destination, including a corrupt store',async t=>{
  const {pool,lanes:[lane]}=await ports(1);
  const {grant,costs}=hostGrant();
  const p=pool.prepare(key,source,0,stride,true,{issued:false,witnessed:false,place:grant.place});
  const set=Uint8Array.prototype.set;
  const copy=t.mock.method(Uint8Array.prototype,'set',function(src,offset){
    set.call(this,src,offset);
    if(this.buffer instanceof SharedArrayBuffer&&this.byteOffset===stride)this[0]^=1;
  });
  const reply=await execute(lane.packet);
  copy.mock.restore();
  assert.notEqual(reply.payload,key);
  lane.onmessage({data:reply});
  await assert.rejects(p,/Invalid concurrent proof/);
  grant.finish();
  assert.equal(costs.operandCommittedBytes,0);
  assert.equal(costs.operandAbandonedBytes,stride);
});
