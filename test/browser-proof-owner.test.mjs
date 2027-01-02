import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {prelude,transport,lanes,lower} from '../tools/proof-owner/lower.mjs';
import {prelude as physical} from '../tools/proof-owner/placement.mjs';
import {proofOwner,lowerOwner} from '../prism/obligations/proof-owner.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
const {laneProgram}=await import('../tools/settle/lower.mjs');

const modules={};
await prelude((name,input,output)=>{modules[name]={input,output};});
await physical((name,input,output)=>{
  assert.equal(input,modules[name].input);
  modules[name].physical=output;
});
await payloadReady;
assert.equal(modules['lanes.mjs'].output,lanes());
const materialize=arm=>{
  const text=modules['gather.mjs'][arm];
  const start=text.indexOf('async function materialize(');
  const end=text.indexOf('export function tensorGather(');
  assert(start>=0&&end>start);
  return Function(text.slice(start,end)+';return materialize;')();
};
const program=new Map([['ready/transport',transport()],['pins/lanes',lanes()],
  ['pins/physical',modules['lanes.mjs'].physical],['pins/reference',laneProgram('lanes.mjs')]]);
async function instance(name){
  const url=new URL('../tools/'+(name.startsWith('pins/')?'pins/lanes':name)+'.mjs?'+name,import.meta.url);
  const h=registerHooks({load(path,ctx,next){
    const r=next(path,ctx);
    return path===url.href?{...r,source:program.get(name)}:r;
  }});
  return import(url).finally(()=>h.deregister());
}
const {transport:create}=await instance('ready/transport');
const candidate=await instance('pins/lanes');
const control=await instance('pins/reference');
const placement=await instance('pins/physical');
const raw=Uint8Array.of(19,21,33,19,55,21);
const keys=Array.from(raw,(_,i)=>payloadKappa(raw.subarray(i,i+1)));

test('only unwitnessed and unassigned spans contribute to the residual',()=>{
  const expr=Function('prior','delegate',lowerOwner(proofOwner(),'prior','delegate'));
  for(const proof of [false,true])for(const delegated of [false,true])
    assert.equal(expr(proof,delegated),!proof&&!delegated);
  const src=modules['gather.mjs'].input;
  assert.throws(()=>lower('gather.mjs',src.replace('try {\n      const bytes=await ahead.consume','try {await 0;\n      const bytes=await ahead.consume')));
});

// Simulate the exact post-placement channel so the last raw leaf can
// arrive with the acquisition port idle, or before it returns.
async function trial(arm,offsets,first,{corrupt=false,unbound=false,failed=false}={}){
  let posts=0,closed=false;
  const team=({output:candidate,input:control,physical:placement})[arm].verification(()=>({
    postMessage({id,bytes}){
      posts++;
      queueMicrotask(()=>this.onmessage({data:{id,size:bytes.length,offset:bytes.byteOffset,
        payload:payloadKappa(bytes),micros:1}}));
    },
    terminate(){closed=true;}
  }));
  team.admit(2);
  const source=new Blob([raw]),proofs=new Map([[4,{payload:keys[4],stride:1}]]);
  const selected=new Map(),resident=new Map([[keys[2],{}]]);
  const batch={start:0,length:source.size,retention:offsets.length,frames:offsets.map(i=>({payload:keys[i]}))};
  const storage=new Uint8Array(new SharedArrayBuffer(raw.length));
  const places=[];
  const place=(key,bytes)=>{
    assert(!places.includes(key));
    places.push(key);
    const ptr=keys.indexOf(key);
    storage.set(bytes,ptr);
    return {ptr,micros:0};
  };
  const completions=new Map();
  const ahead={stats:{transportWaitMicros:0},match:()=>true,async consume(g,key,span){
    const i=span.relative;
    span.delegated=i===0;
    const job=Promise.withResolvers();
    completions.set(i,job);
    await job.promise;
    if(i===0&&failed)throw Error('lost delegated receipt');
    if(i===0&&!unbound)span.verified={verified:key,micros:1};
    return Uint8Array.of(raw[i]^(corrupt&&i===1?1:0));
  }};
  const result=materialize(arm)(batch,{source,proofs},resident,selected,offsets,
    'test',0,1,place,team,ahead,()=>storage);
  const rejected=corrupt||unbound||failed;
  const reason=failed?/lost delegated/:corrupt?/identity mismatch/:/ownership/;
  const joined=rejected?assert.rejects(result,reason):result;
  const order=[...completions.keys()];
  if(!first)order.reverse();
  for(const i of order){
    assert.equal(selected.size,0);
    completions.get(i).resolve();
    await Promise.resolve();
  }
  await joined;
  if(rejected)assert.equal(selected.size,0);
  else assert.equal(selected.size,offsets.length);
  return {posts,closed,places,storage,local:team.stats.proofJobs};
}

test('a delegated proof cannot strand the last local job on a peer',async()=>{
  for(const first of [true,false]){
    const offsets=[0,1,2,3,4,5];
    const before=await trial('input',offsets,first),after=await trial('output',offsets,first);
    assert.equal(before.posts,1);
    assert.equal(after.posts,0);
    assert.equal(after.local,1);
    assert.equal(after.places.length,3);
    assert.deepEqual(after.storage,before.storage);
    const independent=await trial('output',[0,1,2,4],first);
    assert.equal(independent.posts,0);
  }
});
test('independent raw leaves still admit a peer and preserve byte order',async()=>{
  for(const first of [true,false]){
    const row=await trial('output',[1,4,0],first);
    assert.equal(row.local,1);
    const more=await trial('output',[1,3,4],first);
    assert.equal(more.posts,1);
    assert.equal(more.local,2);
    assert.deepEqual([...more.storage],[19,21,0,0,55,0]);
  }
});
test('unbound delegation and bad bytes cannot release a descriptor',async()=>{
  for(const option of [{corrupt:true},{unbound:true}])
    await trial('output',[0,1,4],false,option);
});

test('transport distinguishes delegated, witnessed and raw arrivals before any promise settles',async()=>{
  const source=new Blob([raw]);
  for(const advance of [true,false])for(const delegated of [true,false]){
    const grant={source,length:raw.length,start:0,capacity:1,retention:1,proofs:new Map(),spare:0};
    const stage=create(()=>({prepare:true}),()=>keys[1]);
    const team={available:()=>Number(delegated),prepare:()=>delegated?
      Promise.resolve({verified:keys[1],buffer:raw.slice(1,2).buffer,micros:1}):undefined};
    if(advance)stage.extend(grant,[1,1,0,0,0,0],[0],1,new Set(),team);
    const span={relative:1};
    const result=stage.consume(grant,keys[1],span,1,team);
    assert.equal(!!span.delegated,delegated);
    assert.deepEqual(await result,raw.slice(1,2));
    assert.equal(!!span.verified,delegated);
    const known={relative:1,proof:{payload:keys[1],stride:1}};
    assert.deepEqual(await stage.consume(grant,keys[1],known,1,team),raw.slice(1,2));
    assert.equal(known.delegated,undefined);
  }
});

test('a delegated or witnessed span needs placement until the bytes arrive',async()=>{
  // The raw leaf arrives first or last. Both schedules encounter the
  // identical distinct physical keys and do the same numerical work.
  for(const prior of [0,4]){
    const rawFirst=await trial('physical',[prior,1],false);
    const rawLast=await trial('physical',[prior,1],true);
    assert.equal(rawFirst.posts,1);
    assert.equal(rawLast.posts,0);
    assert.equal(rawFirst.local,1);
    assert.equal(rawLast.local,1);
    assert.deepEqual(rawFirst.storage,rawLast.storage);
    assert.deepEqual(new Set(rawFirst.places),new Set(rawLast.places));
  }
});
test('all receipts join even when the last unresolved check has finished',async()=>{
  for(const arm of ['output','physical'])for(const first of [true,false]){
    for(const fault of [{failed:true},{unbound:true},{corrupt:true}])
      await trial(arm,[0,1,2,3,4,5],first,fault);
    const empty=await trial(arm,[2,4],first);
    assert.equal(empty.local,0);
    assert.equal(empty.posts,0);
    assert.deepEqual(empty.places,[keys[4]]);
  }
});

test('the ownership ledger rejects impossible counts independently of byte prices',async()=>{
  const {ledger}=await import('../prism/obligations/proof-ledger.mjs');
  const {resolve}=ledger();
  const record={proofJobs:3,peerViews:1,sharedProofJobs:1,leafReads:4,
    localUniqueBytes:13,peerViewBytes:2,sharedProofBytes:3,localBytes:15,sourceBytes:22};
  assert.deepEqual(resolve(record),{localProofs:1,repeatedReads:1,localProofBytes:8,
    repeatedBytes:2,otherBytes:7});
  for(const change of [{leafReads:3},{peerViews:2},{sharedProofJobs:3},{peerViewBytes:11},
    {localBytes:13},{peerViews:0},{proofJobs:null},{localUniqueBytes:undefined},{sourceBytes:14}])
    assert.throws(()=>resolve({...record,...change}));
});
