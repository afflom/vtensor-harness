import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../tools/ready/lower.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';

// Observe the exact module text on its way to esbuild. Only the test
// compilation exports the allocator. No test addresses enter the worker.
const path=name=>new URL('../'+name,import.meta.url).href;
const pass=path('tools/advance/lower.mjs?capture');
const modules=new Map();
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url===pass)return {...r,source:replace(Buffer.from(r.source).toString(),
    '{lower,modules(b)','{lower(name,t){const s=lower(name,t);capture.set(name,s);return s;},modules(b)')+
    '\nexport const capture=new Map();'};
  return modules.has(url)?{...r,source:modules.get(url)}:r;
}});
const build=await import(pass);
await build.prelude();
for(const name of ['residency','placement'])modules.set(path('src/prism/'+name+'.mjs'),build.capture.get(name+'.mjs'));
modules.set(path('tools/pins/ingress.mjs'),build.ingress());
modules.set(path('tools/ready/transport.mjs'),build.transport());
modules.set(path('tools/pins/lanes.mjs'),build.capture.get('lanes.mjs'));
modules.set(path('tools/pins/lane.mjs'),build.worker());
const port=globalThis.self={};
const [{residency},,,{transport},{verification}]=await Promise.all([...modules.keys()].map(k=>import(k)))
  .finally(()=>hook.deregister());
await payloadReady;

const data=Uint8Array.of(5,4,1,3),stride=data.length,key=payloadKappa(data);
function provider(count){
  const capacity=count*stride,bytes=new Uint8Array(new SharedArrayBuffer(capacity+stride)).fill(101);
  const pool=residency(capacity);
  pool.map(stride,capacity,()=>bytes);
  const costs={operandReservedBytes:0,operandPlacedBytes:0,operandPlaceMicros:0,
    operandAbandonedBytes:0,operandCommittedBytes:0,operandEarlyBytes:0};
  const grant=pool.fence({costs,barrier(){},release(){}});
  return {pool,grant,costs,bytes};
}
async function execute(packet){
  let result;
  port.postMessage=(data,transfer)=>{result=structuredClone(data,{transfer});};
  await port.onmessage({data:structuredClone(packet)});
  return result;
}
async function start(){
  const lane={postMessage(msg){this.packet=structuredClone(msg);},terminate(){this.closed=true;}};
  const team=verification(()=>lane);
  team.admit(2);
  const one=team.batch(2)(key,data);
  lane.onmessage({data:await execute(lane.packet)});
  await one;
  const generation={start:0,length:stride*2,capacity:stride,retention:1,
    source:new Blob([data,data]),proofs:new Map()};
  const ahead=transport(()=>({prepare:true}),()=>key);
  const env=provider(2);
  const {pool,grant}=env;
  const current=pool.claim(stride,()=>({restore:0,write:0}),()=>assert.fail('displacement'),pool.acquire(stride),true);
  ahead.extend(generation,[1,1],[0],stride,new Map(),team,undefined,undefined,grant.place);
  grant.finish();
  assert(current.pinned);
  assert.equal(pool.stats().poolLiveBytes,2*stride);
  assert.notEqual(current.block.ptr,lane.packet.target.byteOffset);
  pool.unlock();
  assert(!current.pinned);
  return {...env,lane,team,ahead,generation,current};
}

test('the generated eligibility requires an independent interval and simultaneous byte credit',()=>{
  const may=Function('return '+build.plan.expression)();
  for(const a of [true,false])for(const b of [true,false])for(const c of [true,false])
    for(const d of [true,false])for(const e of [true,false])for(const f of [true,false])
      for(const g of [true,false])for(const h of [true,false])
        assert.equal(may(a,b,c,d,e,f,g,h),(a&&(b||c))||(d&&e&&f&&g&&h));
  const {pool,grant}=provider(2);
  pool.resize(stride);
  const target=grant.place.advance(key,stride);
  assert(target);
  assert.throws(()=>grant.place.advance(key,stride));
  pool.unlock();
  assert.equal(grant.place.advance('other',stride),undefined);
  assert.throws(()=>pool.prepare(1,stride));
  assert.throws(()=>pool.resize(0));
  assert.throws(()=>grant.reserve(new Set(['unrelated']),stride));
  assert.throws(()=>grant.reserve(new Set([key]),stride+1));
  grant.place.withdraw();
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('the physical join keeps the unpublished writer and reuses its exact target',async()=>{
  const {grant,pool,bytes,current,lane,team,ahead,generation,costs}=await start();
  const reply=await execute(lane.packet);
  assert.equal(reply.buffer,undefined);
  assert(bytes.slice(current.block.ptr,current.block.ptr+stride).every(b=>b===101));
  assert.equal(costs.operandCommittedBytes,0);
  const span={relative:stride};
  assert(ahead.match(generation,new Map([[key,span]])));
  grant.reserve(new Set([key]),stride);
  const read=ahead.consume(generation,key,span,stride,team,grant.place);
  lane.onmessage({data:reply});
  const received=await read;
  assert.deepEqual(received,data);
  assert.throws(()=>grant.place(key,received.slice(),span.verified));
  const placed=grant.place(key,received,span.verified);
  const {ptr}=pool.install(placed,1,()=>{},key);
  assert.equal(ptr,reply.offset);
  assert.equal(team.stats.advanceBytes,stride);
  assert.equal(costs.operandReservedBytes,stride);
  assert.equal(costs.operandCommittedBytes,stride);
  grant.complete();
});

test('a changed generation must drain its peer before reclaiming the destination',async()=>{
  const {grant,pool,lane,ahead,generation,costs}=await start();
  assert(!ahead.match({...generation},new Map([[key,{relative:stride}]])));
  assert(!ahead.match(generation,new Map([[key,{relative:0}]])));
  const draining=ahead.withdraw();
  await Promise.resolve();
  assert.equal(pool.stats().poolLiveBytes,2*stride);
  lane.onmessage({data:await execute(lane.packet)});
  await draining;
  assert.equal(pool.stats().poolLiveBytes,stride);
  assert.equal(costs.operandAbandonedBytes,stride);
  assert.equal(costs.operandCommittedBytes,0);
  assert.throws(()=>grant.place.lend(key,stride));
});

test('an invalid destination acknowledgement cannot satisfy an adopted grant',async()=>{
  const {grant,pool,lane,team,ahead,generation,costs}=await start();
  grant.reserve(new Set([key]),stride);
  const read=ahead.consume(generation,key,{relative:stride},stride,team,grant.place);
  lane.onmessage({data:{...await execute(lane.packet),offset:0}});
  await assert.rejects(read,/Invalid concurrent proof/);
  await ahead.withdraw();
  grant.finish();
  assert.equal(pool.stats().poolLiveBytes,stride);
  assert.equal(costs.operandAbandonedBytes,stride);
  assert.equal(team.stats.advanceJobs,0);
});

test('only a consumed zero-obligation extent can fund an early claim',()=>{
  for(const blocker of ['reader','next','hot','unrelated',null]){
    const {pool,grant}=provider(1);
    const p=pool.claim(stride,()=>({restore:1,write:0}),grant.retire,pool.acquire(stride),true);
    if(blocker!=='reader')pool.unlock();
    if(blocker==='next')pool.demand(p,1);
    if(blocker==='hot'){
      pool.touch(p);
      pool.unlock();
    }
    if(blocker!=='unrelated')pool.exhaust(p);
    const target=grant.place.advance(key,stride);
    assert.equal(!!target,!blocker);
    assert.equal(pool.stats().poolLiveBytes,stride);
    assert.equal(pool.stats().reclaimedBytes,blocker?0:stride);
    assert.equal(pool.stats().poolRetiredBytes,blocker?0:stride);
    if(target){
      assert.equal(target.byteOffset,p.block.ptr);
      grant.place.withdraw();
      assert.equal(pool.stats().poolLiveBytes,0);
    }
  }
});
