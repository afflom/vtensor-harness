import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveObjectURL} from 'node:buffer';
import {prelude,lane,transport} from '../tools/direct/lower.mjs';
import {state,receiptBytes,receipt,revoke,complete,costs,settle} from '../tools/direct/shared.mjs';
import {write,issue} from '../tools/direct/port.mjs';
import {future} from '../tools/direct/transaction.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const compiled=await prelude();

test('revocation wins before the publication fence and cannot release a live writer',async()=>{
  const signal=receipt();
  assert.equal(signal.buffer.byteLength,receiptBytes);
  const observed=settle(signal);
  revoke(signal);
  assert.equal(Atomics.load(signal,0),state.revoked);
  assert.throws(()=>costs(signal),/Unpublished/);
  complete(signal,1,2);
  assert.equal(await observed,state.drained);
  assert.throws(()=>costs(signal),/Unpublished/);
  const next=receipt();
  complete(next,7,11);
  revoke(next);
  assert.equal(await settle(next),state.ready);
  assert.deepEqual(costs(next),{micros:7,placement:11});
  assert.equal(await settle(signal),state.drained);
});

test('posting failure or peer termination can never authorize publication',async()=>{
  for(const crash of [true,false]){
    const signal=receipt(),target=new Uint8Array(new SharedArrayBuffer(1));
    const lane={worker:{postMessage(){if(!crash)throw Error();}}};
    const job=issue(lane,{signal,target},kappa(target),new Blob([target.slice()]),{directIssuedBytes:0,directIssuedJobs:0});
    if(crash)lane.pending.reject();
    await assert.rejects(job.accept(),/Unsettled operand writer|Unpublished proof/);
    assert.equal(await settle(signal),crash?state.poison:state.failed);
  }
});

// Execute two descriptors through the generated owner. Simulate the
// delivery order of the browser worker using the real writer and digest.
async function execute(order){
  let issued,script;
  const gate=Promise.withResolvers(),returned=Promise.withResolvers();
  const host=Function('Worker',compiled+';return PrismFrame;')(class {
    constructor(url){script=resolveObjectURL(url);}
    async postMessage(data){
      const {id,bytes,signal}=data;
      if(!signal){
        const response={id,offset:bytes.byteOffset,size:bytes.length,micros:0,payload:kappa(bytes)};
        queueMicrotask(()=>this.onmessage({data:response}));
        return;
      }
      assert.equal(issued,undefined);
      issued=data;
      if(order==='last'||order==='withdraw')await gate.promise;
      if(order==='corrupt')data.source=new Blob([new Uint8Array(data.target.length)]);
      await write(data);
      returned.resolve();
    }
    terminate(){}
  });
  await host.payloadReady;
  const raw=Uint32Array.of(5,7,11,13),stride=raw.BYTES_PER_ELEMENT;
  const source=new Blob([raw]);
  const table=new Uint8Array(Buffer.concat([...raw.keys()].map(i=>Buffer.from(
    kappa(new Uint8Array(raw.buffer,i*stride,stride)).split(':')[1],'hex'))));
  const heap=new Uint8Array(new SharedArrayBuffer(512)),words=new Uint32Array(heap.buffer);
  const {pool}=host.cellStore();
  let cursor=raw.byteLength;
  pool.bind(bytes=>{cursor+=bytes;return cursor-bytes;},()=>{},()=>heap);
  pool.resize(raw.byteLength+(order==='tight'?0:receiptBytes));
  const receipts=[];
  const gather=host.tensorGather(async name=>({lanes:2,spare:0,source,start:0,length:source.size,
    retention:2,capacity:2*stride,authority:0,table,seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',source.size)}),
    row=>receipts.push(row),pool);
  const use=(base,route=[1,1,1,1])=>gather('test',0,[base,base+stride],stride,'expert',()=>heap,base,route);
  await use(0);

  if(order==='tight')assert.equal(issued,undefined);
  else{
    assert(issued);
    const previous=words.slice(0,2);
    assert(!previous.includes(issued.target.byteOffset));
    pool.unlock();
    pool.unlock();
    if(order==='first'||order==='corrupt')await returned.promise;
    assert.deepEqual([...previous].map(ptr=>words[ptr/stride]),[5,7]);
    assert.equal(words[2],0);
  }
  const next=order==='withdraw'?use(0,[1,1,0,0]):use(2*stride);
  if(order==='last'||order==='withdraw'){
    await new Promise(setImmediate);
    assert.equal(receipts.length,1);
    assert.equal(words[2],0);
    assert.equal(Atomics.load(issued.signal,0),order==='last'?state.writing:state.revoked);
    gate.resolve();
  }
  if(order==='corrupt'){
    await assert.rejects(next,/Unpublished proof/);
    assert.equal(words[2],0);
    assert.equal(receipts.length,1);
  }else{
    await next;
    if(order!=='withdraw'){
      assert.deepEqual([...words.slice(0,4)].map(ptr=>words[ptr/stride]),[...raw]);
      assert.equal(pool.stats().proofJobs,raw.length);
      if(issued)assert.equal(words[2],issued.target.byteOffset);
    }
    assert.equal(receipts.length,2);
  }
  pool.unlock();
  const stats=pool.stats();
  assert.equal(stats.operandPins,stats.operandDrains);
  assert.equal(stats.directIssuedBytes,stats.directAcceptedBytes+stats.directRevokedBytes);
  assert.equal(stats.operandReservedBytes,stats.operandCommittedBytes+stats.operandAbandonedBytes);
  return {...stats,script};
}
test('the numerical descriptor consumes the same verified destination in either completion order',async()=>{
  for(const order of ['first','last']){
    const stats=await execute(order);
    assert.equal(stats.directReadyJobs,Number(order==='first'));
    assert.equal(stats.directIssuedJobs,1);
    assert.equal(stats.directAcceptedBytes,Uint32Array.BYTES_PER_ELEMENT);
  }
});
test('insufficient capacity for control and operand prohibits an advance grant',async()=>{
  assert.equal((await execute('tight')).directIssuedJobs,0);
});
test('a digest mismatch discards the entire unpublished group',async()=>{
  assert.equal((await execute('corrupt')).directAcceptedBytes,0);
});
test('a different descriptor must join the revoked writer before release',async()=>{
  assert.equal((await execute('withdraw')).directRevokedBytes,Uint32Array.BYTES_PER_ELEMENT);
});

test('the embedded lane writes only the granted bytes and never posts the operand back',async()=>{
  const {build}=await import('esbuild');
  const {resolve}=await import('node:path');
  const artifact=(await build({stdin:{contents:lane,resolveDir:resolve('tools/pins')},
    bundle:true,minify:true,write:false})).outputFiles[0].text;
  const {script}=await execute('first');
  assert.equal(await script.text(),artifact);
  const messages=[];
  const peer={postMessage:message=>messages.push(message)};
  Function('self',artifact)(peer);
  const raw=Uint8Array.of(1,2,3,4),key=kappa(raw);
  const region=new Uint8Array(new SharedArrayBuffer(raw.length*3)).fill(255);
  const target=region.subarray(raw.length,2*raw.length);
  for(const which of ['wrong length','wrong contents','ok']){
    const signal=receipt();
    const source=new Blob([which==='ok'?raw:which==='wrong length'?raw.slice(1):raw.slice().reverse()]);
    await peer.onmessage({data:structuredClone({signal,source,key,target})});
    assert.equal(await settle(signal),which==='ok'?state.ready:state.failed);
    assert.deepEqual(messages,[]);
    assert(region.slice(0,raw.length).every(v=>v===255));
    assert(region.slice(2*raw.length).every(v=>v===255));
  }
  assert.deepEqual(target,raw);
});

test('reusing a physical span confers no authority on an earlier receipt',()=>{
  const grants=new Map(),costs={operandReservedBytes:0,operandAbandonedBytes:0};
  const region=new Uint8Array(new SharedArrayBuffer(8));
  let live=0;
  const add=bytes=>{live+=bytes;return {bytes};};
  const release=offer=>{live-=offer.bytes;};
  const pool=future({
    heap:()=>region,purchase:(size,metadata)=>{
      assert.equal(live,0);
      assert.equal(metadata,receiptBytes);
      return region.byteLength-size;
    },
    claim:(_,size)=>add(size),metadata:add,drop:release,discard:release
  },grants,costs);
  const original=pool.advance('leaf',4),old=original.signal;
  assert.equal(live,receiptBytes+4);
  assert.throws(()=>pool.advance('leaf',4),/Duplicate/);
  assert.throws(()=>pool.release('leaf',true),/Live/);
  revoke(old);
  assert.throws(()=>pool.release('leaf',false),/Live/);
  complete(old,1,1);
  pool.release('leaf',false);
  assert.equal(live,0);
  const next=pool.advance('leaf',4);
  assert.equal(next.ptr,original.ptr);
  assert.notEqual(next.signal.buffer,old.buffer);
  assert.throws(()=>pool.release('leaf',true),/Live/);
  complete(next.signal,1,2);
  pool.release('leaf',true);
  assert.equal(grants.get('leaf'),next);
  assert.equal(live,4);
  assert(!('signal' in next||'control' in next));
  assert.equal(costs.operandReservedBytes-costs.operandAbandonedBytes,live);
});

test('every peer must settle before a cohort is admitted or discarded',async()=>{
  const {build}=await import('esbuild');
  const {resolve}=await import('node:path');
  const [script]=(await build({stdin:{contents:transport,resolveDir:resolve('tools/ready')},
    bundle:true,format:'iife',globalName:'route',write:false})).outputFiles;
  const {transport:make}=Function(script.text+';return route;')();
  const {guest}=await import('../tools/pins/owner.mjs');
  const {program}=await import('../tools/pins/program.mjs');
  const {record,encoded}=program();
  const decide=guest(record,Buffer.from(encoded,'base64'),record.wasm);
  const keys=['a','b'];
  for(const first of keys)for(const failure of [undefined,...keys]){
    const ready=new Map(keys.map(key=>[key,Promise.withResolvers()]));
    const source={source:new Blob(['abc']),start:0,length:3,retention:2,capacity:2,proofs:new Map()};
    const spans=new Map(keys.map((key,i)=>[key,{relative:i+1}]));
    const events=[];
    const stage=make(decide,(_,i)=>keys[i-1],{
      resolveWrite(key,accepted){events.push([key,accepted]);}
    },list=>events.push([...list]));
    stage.extend(source,[1,1,1],[0],1,new Set(),{available:()=>ready.size,
      stats:{directAcceptedBytes:0,directRevokedBytes:0,directJoinMicros:0},
      prepare(key){return {accept:()=>ready.get(key).promise,drain:async()=>{},cancel(){}};}});
    const resolution=stage.bind(source,spans,keys,1);
    for(const key of [first,keys.find(k=>k!==first)]){
      assert.deepEqual(events,[]);
      if(key===failure)ready.get(key).reject(Error('invalid receipt'));
      else ready.get(key).resolve({verified:key,bytes:Uint8Array.of(1)});
      await Promise.resolve();
    }
    if(failure){
      await assert.rejects(resolution,/invalid receipt/);
      assert.deepEqual(events,[]);
      await stage.withdraw();
      assert.deepEqual(events,keys.map(k=>[k,false]));
    }else{
      await resolution;
      assert.deepEqual(events,[...keys.map(k=>[k,true]),keys]);
      for(const key of keys)await stage.consume(source,key,spans.get(key),1);
    }
    assert.equal(stage.pending,0);
  }
});
