import assert from 'node:assert/strict';
import test from 'node:test';
import {program,incidence} from '../tools/pins/program.mjs';
import {bundle} from '../tools/pins/lower.mjs';
import {guest} from '../tools/pins/owner.mjs';
import {buildObligations} from '../tools/build-obligations.mjs';
import {bind} from '../prism/obligations/instance.mjs';
import {identity} from '../src/prism/intent.mjs';
import {frame,viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const artifact=program();
const bytes=Buffer.from(artifact.encoded,'base64');
const resolve=guest(artifact.record,bytes,artifact.record.wasm);
const generated=await bundle(artifact);
const worker=Function(generated+';return PrismFrame;')();
await worker.payloadReady;

test('shared holds and ordered occurrences agree with the unsplit operand compiler',()=>{
  const read=incidence();
  const {record,bytes}=buildObligations([read,{...read,consumer:identity('peer')}]);
  const evaluate=bind(record,bytes,record.wasm);
  const {facts,uses,views}=record.manifest;
  for(let mask=0;mask<2**facts.length;mask++){
    const known=new Set(facts.filter((_,i)=>mask&(1<<i)));
    const out=evaluate(known);
    const results=uses.map(u=>resolve(known.has(u.permit),u.dependencies.every(x=>known.has(x)),
      known.has(views[0].verified),known.has(u.held)));
    for(const [i,u] of uses.entries()){
      for(const op of ['eligible','readable','acquire'])
        assert.equal(!!results[i][op],out.some(x=>x.op===op&&x.key===u.key));
    }
    for(const op of ['pinned','demanded'])
      assert.equal(results.some(r=>r[op]),out.some(x=>x.op===op));
    assert.equal(!results.some(r=>r.pinned)&&results.some(r=>r.prepare),out.some(x=>x.op==='prepare'));
  }
  const broken=bytes.slice();
  broken[0]^=1;
  assert.throws(()=>guest(artifact.record,broken,record.wasm),/Changed operand program/);
});

function fixture(capacity,read,confirm=()=>{},host=worker){
  const heap=new Uint8Array(new SharedArrayBuffer(128+capacity));
  const {pool}=host.cellStore();
  const allocated=new Map();
  pool.bind(n=>{
    let cursor=heap.length-capacity;
    for(const [ptr,size] of [...allocated].sort(([a],[b])=>a-b)){
      if(cursor+n<=ptr)break;
      cursor=ptr+size;
    }
    assert(cursor+n<=heap.length);
    assert(!allocated.has(cursor));
    allocated.set(cursor,n);
    return cursor;
  },p=>assert(allocated.delete(p),'release must name a live allocation'),()=>heap);
  pool.resize(capacity);
  const gather=host.tensorGather(read,confirm,pool);
  return {pool,heap,words:new Uint32Array(heap.buffer,0,Math.floor(heap.length/4)),
    run:(offsets,route,ranks,dest=0)=>gather('projection',0,offsets,4,route?'expert':'row',()=>heap,dest,route,ranks)};
}
const rows=async(name,offsets,stride,role)=>offsets.map(off=>({
  ...frame(new Uint8Array(stride).fill(1).buffer,name,off,stride,role),retention:offsets.length
}));

test('only one physical allocation for identical bytes with distinct, ordered row ports',async()=>{
  const {pool,words,run}=fixture(4,rows);
  await run([4,0,4]);
  assert.equal(words[0],words[1]);
  assert.equal(words[2],words[1]);
  assert.equal(pool.stats().poolLiveBytes,4);
  assert.equal(pool.stats().operandPins,1);
  assert.equal(pool.stats().operandShares,2);
  assert.throws(()=>pool.resize(0),/Insufficient/);
  assert.throws(()=>pool.vacate(words[0]),/lease/);
  pool.unlock();
  assert.equal(pool.stats().operandDrains,1);
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
  pool.resize(4);
  await run([0]);
  pool.unlock();
  assert.equal(pool.stats().operandDrains,2);
  assert.equal(pool.stats().operandPinnedBytes,pool.stats().operandDrainedBytes);
});

test('in-flight cancellation drains before release and closes admission after failed transport',async()=>{
  const pending=Promise.withResolvers();
  const {pool,run,words}=fixture(4,()=>pending.promise);
  const operation=run([0]);
  assert.throws(()=>pool.unlock(),/lease/);
  await assert.rejects(run([4]),/lease/);
  pending.reject(new DOMException('cancel','AbortError'));
  await assert.rejects(operation,/cancel/);
  assert.equal(words[0],0);
  assert.equal(pool.stats().operandPins,0);
  await assert.rejects(run([0]),/lease/);
  pool.unlock();
});

test('descriptor overlap, forged payload, and an undersized grant cannot publish readable inputs',async()=>{
  const forged=async(...args)=>{
    const f=await rows(...args);
    new Uint8Array(f[0].buffer)[0]^=1;
    return f;
  };
  for(const [limit,source,dest] of [[4,rows,128],[4,forged,0],[3,rows,0]]){
    const {pool,run}=fixture(limit,source,assert.fail);
    await assert.rejects(run([0],undefined,undefined,dest));
    assert.equal(pool.stats().operandAcquires,0);
    pool.resize(0);
  }
});

test('only a completed signed representation replaces a pinned verified source',async()=>{
  for(const complete of [false,true]){
    const raw=Uint32Array.of(802,901);
    const {pool,run,words}=fixture(12,async(name,offsets,stride,role)=>{
      return {...await experts(raw)(name,offsets,stride,role),retention:1,
        projection:{family:'layer',index:0,consumers:1}};
    });
    const claim=pool.claim;
    const writers=new Map();
    pool.claim=(...args)=>{
      const offer=claim(...args);
      writers.set(offer.block.ptr,offer);
      return offer;
    };
    const select=()=>run([0],[1,0],{format:1,width:1,rows:1,workers:1,rankBytes:8,slots:1,prices:[20,21,1]});
    await select();
    const original=words[0];
    await select();
    const pending=words[1];
    assert(pending&&pending!==original);
    const writer=writers.get(pending);
    assert(writer.pinned);
    assert.throws(()=>pool.vacate(pending),/lease/);
    assert.throws(()=>pool.unpin(writer),/lease/);
    assert.throws(()=>pool.release(writer),/lease/);
    if(complete)Atomics.add(words,pending/4,1);
    await select();
    assert.equal(words[0],complete?0:original);
    assert.equal(pool.stats().rankPublishes,Number(complete));
    assert.equal(pool.stats().rankIncomplete,Number(!complete));
    pool.unlock();
    assert.equal(pool.stats().operandDrains,3);
  }
});

test('a retired lease cannot revoke the new owner of the same address',async()=>{
  const {pool,run,words}=fixture(4,rows);
  const install=pool.install;
  const placements=[];
  pool.install=(...args)=>{
    const receipt=install(...args);
    placements.push(receipt);
    return receipt;
  };
  await run([0]);
  const [prior]=placements;
  pool.unlock();
  pool.resize(0);
  pool.resize(4);
  await run([0]);
  const current=placements[1];
  assert.equal(current.ptr,prior.ptr);
  assert.notEqual(current.offer,prior.offer);
  assert.throws(()=>pool.touch(prior.offer),/Unknown residency/);
  assert.throws(()=>pool.release(prior.offer),/unknown representation/);
  assert.throws(()=>pool.vacate(prior.ptr),/lease/);
  assert.throws(()=>pool.unpin(current.offer),/lease/);
  assert(current.offer.pinned);
  assert.equal(words[0],current.ptr);
  pool.unlock();
  assert.equal(pool.stats().operandDrains,2);
});

test('the borrowed source stays pinned until a failed asynchronous transfer drains',async()=>{
  const pending=Promise.withResolvers();
  let count=0;
  const {pool,run}=fixture(8,(...args)=>count++?pending.promise:rows(...args));
  await run([0]);
  const next=run([0,4]);
  assert.throws(()=>pool.resize(0),/Insufficient/);
  assert.throws(()=>pool.unlock(),/lease/);
  assert.equal(pool.stats().poolLiveBytes,4);
  pending.reject(Error('withdrawn'));
  await assert.rejects(next,/withdrawn/);
  assert.equal(pool.stats().operandDrains,1);
  assert.equal(pool.stats().operandAcquires,1);
});

test('detached buffers and changed frame coordinates cannot publish a fixed operand',async()=>{
  const name='fixed',data=frame(Uint8Array.of(7).buffer,name,0,1);
  const transferred=structuredClone(data,{transfer:[data.buffer]});
  assert.throws(()=>worker.receiveFixed(data,name,0,1));
  assert.throws(()=>worker.receiveFixed(transferred,name,1,1));
  assert.deepEqual([...worker.receiveFixed(transferred,name,0,1)],[7]);
});

test('indexed prefix evidence cannot grant another occurrence a read',()=>{
  const current=incidence();
  const references=Array.from({length:3},(_,port)=>({...current,port}));
  const {record,bytes}=buildObligations(references);
  const full=bind(record,bytes,record.wasm);
  const {facts,uses,views:[view]}=record.manifest;
  for(let mask=0;mask<2**facts.length;mask++){
    const evidence=new Set(facts.filter((_,i)=>mask&(1<<i)));
    const actual=full(evidence);
    for(const use of uses){
      const prior=uses.some(other=>other!==use&&evidence.has(other.held));
      const hit=resolve(evidence.has(use.permit),use.dependencies.every(x=>evidence.has(x)),
        evidence.has(view.verified),evidence.has(use.held),prior);
      for(const op of ['eligible','readable','acquire'])
        assert.equal(!!hit[op],actual.some(x=>x.op===op&&x.key===use.key));
      assert.equal(!!hit.pinned,actual.some(x=>x.op==='pinned'));
      if(hit.eligible)assert.equal(!!hit.prepare,actual.some(x=>x.op==='prepare'));
    }
  }
});

test('the worker retains the admitted coordinate order across an asynchronous read',async()=>{
  const pending=Promise.withResolvers();
  const {pool,run,words,heap}=fixture(8,async(name,offsets,stride,role)=>{
    const result=offsets.map(off=>({...frame(new Uint8Array(stride).fill(off+1).buffer,
      name,off,stride,role),retention:offsets.length}));
    offsets.reverse();
    await pending.promise;
    return result;
  });
  const indices=[0,4];
  const job=run(indices);
  indices.reverse();
  pending.resolve();
  await job;
  assert.deepEqual([heap[words[0]],heap[words[1]]],[1,5]);
  pool.unlock();
});

test('a resident cannot be vacated by address before, during or after the read join',async()=>{
  const pending=Promise.withResolvers();
  const {pool,run,words}=fixture(4,(...args)=>args[1][0]===0?rows(...args):pending.promise);
  const install=pool.install;
  let source;
  pool.install=(...args)=>source=install(...args);
  await run([0]);
  const ptr=words[0];
  pool.unlock();
  assert.throws(()=>pool.vacate(ptr),/lease/);
  assert.throws(()=>pool.release(source.offer),/lease/);
  const active=run([0,4]);
  assert.throws(()=>pool.unpin(source.offer),/lease/);
  assert.throws(()=>pool.vacate(ptr),/lease/);
  pending.resolve(await rows('projection',[4],4,'row'));
  await active;
  assert.equal(words[0],ptr);
  assert.equal(words[1],ptr);
  pool.unlock();
  assert.throws(()=>pool.vacate(ptr),/lease/);
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('descriptor writes cannot alias an unrelated live state allocation',async()=>{
  const {pool,run,heap}=fixture(8,rows,assert.fail);
  const ptr=pool.acquire(4);
  const state=pool.claim(4,()=>({restore:0,write:0}),()=>{},ptr);
  heap.fill(19,ptr,ptr+4);
  pool.unlock();
  await assert.rejects(run([0],undefined,undefined,ptr),/overlaps/);
  assert.deepEqual([...heap.subarray(ptr,ptr+4)],[19,19,19,19]);
  assert.throws(()=>pool.vacate(ptr),/lease/);
  assert.throws(()=>pool.vacate(ptr,{...state}),/lease/);
  pool.release(state);
  pool.vacate(ptr,state);
});

test('a fixed transfer has one owner even if the input frame object is retained',()=>{
  const fixed=frame(Uint8Array.of(3,8).buffer,'x',0,2);
  const before=new Uint8Array(fixed.buffer);
  const received=worker.receiveFixed(fixed,'x',0,2);
  assert.equal(before.byteLength,0);
  assert.deepEqual([...received],[3,8]);
  assert.throws(()=>worker.receiveFixed(fixed,'x',0,2));
});

test('a rejection after alias acquisition drains the whole invocation exactly once',async()=>{
  const failure=new DOMException('withdrawn','AbortError');
  const {pool,run}=fixture(4,rows,()=>{
    assert.throws(()=>pool.unlock(),/lease/);
    throw failure;
  });
  await assert.rejects(run([0,0,0]),error=>error===failure);
  const before=pool.stats();
  assert.equal(before.operandPins,1);
  assert.equal(before.operandShares,2);
  assert.equal(before.operandDrains,1);
  assert.equal(before.operandPinnedBytes,before.operandDrainedBytes);
  pool.unlock();
  assert.equal(pool.stats().operandDrains,before.operandDrains);
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('a descriptor cannot wrap the WASM address space or the host integer domain',async()=>{
  for(const dest of [2**32-4,Number.MAX_SAFE_INTEGER-3]){
    const {pool,run}=fixture(4,assert.fail,assert.fail);
    await assert.rejects(run([0,0],undefined,undefined,dest),/outside workspace/);
    assert.equal(pool.stats().operandAcquires,0);
  }
});

test('a join callback cannot trigger release of its own enclosing join',async()=>{
  const {pool,run}=fixture(4,rows);
  await run([0]);
  pool.afterRead(()=>{
    assert.throws(()=>pool.unlock(),/Reentrant lease barrier/);
    assert.equal(pool.stats().operandDrains,0);
  });
  pool.unlock();
  assert.equal(pool.stats().operandDrains,1);
});

function experts(raw){
  const source=new Blob([raw]);
  return async(name,offsets,stride)=>{
    const table=new Uint8Array(Buffer.concat(Array.from(raw.keys(),i=>
      Buffer.from(kappa(new Uint8Array(raw.buffer,i*stride,stride)).split(':')[1],'hex'))));
    return {lanes:1,source,start:0,length:source.size,retention:raw.length,authority:0,table,
      seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',source.size)};
  };
}

test('an out-of-order arrival fills its own charged destination before the group joins',async t=>{
  const raw=Uint32Array.of(711,922);
  const {pool,words,run}=fixture(raw.byteLength,experts(raw));
  const pending=Promise.withResolvers(),next=Promise.withResolvers();
  let reads=0;
  const read=Blob.prototype.arrayBuffer;
  t.mock.method(Blob.prototype,'arrayBuffer',function(){
    if(!reads++)return pending.promise;
    return read.call(this).then(bytes=>{
      setImmediate(next.resolve);
      return bytes;
    });
  });
  const result=run([0,4],[1,1]);
  await next.promise;
  const during=pool.stats();
  assert.equal(during.poolLiveBytes,raw.byteLength);
  assert.equal(during.operandReservedBytes,raw.byteLength);
  assert.equal(during.operandPlacedBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(during.operandCommittedBytes,0);
  assert.equal(during.operandAcquires,0);
  assert.deepEqual([...words.slice(0,2)],[0,0]);
  assert(words.includes(raw[1]));
  assert.throws(()=>pool.resize(0),/Insufficient/);
  assert.throws(()=>pool.claim(1,()=>({write:0,restore:0}),()=>{}),/Insufficient/);
  pending.resolve(raw.slice(0,1).buffer);
  await result;
  assert.deepEqual([words[words[0]/4],words[words[1]/4]],[...raw]);
  const after=pool.stats();
  assert.equal(after.operandEarlyBytes,raw.byteLength);
  assert.equal(after.operandCommittedBytes,raw.byteLength);
  assert.equal(after.operandAbandonedBytes,0);
  pool.unlock();
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('a corrupt sibling releases all private grants only after outstanding reads settle',async t=>{
  const raw=Uint32Array.of(252,903);
  const {pool,words,run}=fixture(raw.byteLength,experts(raw),assert.fail);
  let reads=0;
  const other=Promise.withResolvers(),next=Promise.withResolvers();
  t.mock.method(Blob.prototype,'arrayBuffer',function(){
    if(reads++)return other.promise;
    setImmediate(next.resolve);
    return Promise.resolve(Uint32Array.of(0).buffer);
  });
  const failure=assert.rejects(run([0,4],[1,1]),/identity mismatch/);
  await next.promise;
  assert.equal(pool.stats().poolLiveBytes,raw.byteLength);
  assert.throws(()=>pool.unlock(),/lease/);
  other.resolve(raw.slice(1).buffer);
  await failure;
  const after=pool.stats();
  assert.equal(after.operandReservedBytes,raw.byteLength);
  assert.equal(after.operandPlacedBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(after.operandAbandonedBytes,raw.byteLength);
  assert.equal(after.operandCommittedBytes,0);
  assert.equal(after.operandAcquires,0);
  assert.equal(after.poolLiveBytes,0);
  assert.deepEqual([...words.slice(0,2)],[0,0]);
  pool.resize(0);
});

test('aliased routed payloads reserve, verify and place one physical representation',async()=>{
  const raw=Uint32Array.of(63,63);
  const {pool,words,run}=fixture(raw.BYTES_PER_ELEMENT,experts(raw));
  await run([0,4],[1,1]);
  assert.equal(words[0],words[1]);
  pool.unlock();
  const closed=pool.stats();
  assert.equal(closed.operandShares,1);
  assert.equal(closed.operandReservedBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(closed.operandEarlyBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(closed.operandCommittedBytes,raw.BYTES_PER_ELEMENT);
  await run([0,4],[1,1]);
  pool.unlock();
  assert.equal(pool.stats().operandPlacedBytes,closed.operandPlacedBytes);
});

test('retirement keeps the immutable source proof and reacquires a fresh charged grant',async()=>{
  const raw=Uint32Array.of(914);
  const read=experts(raw);
  const confirmations=[];
  const {pool,run,words}=fixture(raw.byteLength,async(...args)=>{
    const response=await read(...args);
    if(confirmations.length)delete response.source;
    return response;
  },r=>confirmations.push(r));
  for(const cold of [true,false]){
    pool.resize(raw.byteLength);
    await run([0],[1]);
    assert.equal(words[words[0]/4],raw[0]);
    const observed=confirmations.at(-1).materialized;
    assert.equal(observed.verified.length,Number(cold));
    assert.equal(observed.keys.length,1);
    pool.unlock();
    pool.resize(0);
    assert.equal(pool.stats().poolLiveBytes,0);
  }
  assert.equal(pool.stats().operandEarlyBytes,raw.byteLength*confirmations.length);
  assert.equal(pool.stats().operandCommittedBytes,pool.stats().operandEarlyBytes);
});

test('a tensor grant survives retirement without reopening or inheriting another source',async()=>{
  const raw=Uint32Array.of(432,543);
  const log=[];
  let reads=0;
  const {pool,run,words}=fixture(4,async(...args)=>{
    assert.equal(++reads,1);
    return experts(raw)(...args);
  },r=>log.push(r));
  for(const index of [0,1,0]){
    await run([4*index],index?[0,1]:[1,0]);
    assert.equal(words[words[0]/4],raw[index]);
    pool.unlock();
    pool.resize(0);
    pool.resize(4);
  }
  assert.equal(reads,1);
  assert.deepEqual(log.map(l=>l.selection.offsets),[[0],[4],[0]]);
  assert.deepEqual(log.map(l=>l.materialized.verified.length),[1,1,0]);
  assert.equal(pool.stats().dictionaryReuses,2);
});

test('foreign, altered or partial dictionaries fail closed before any placement',async()=>{
  const raw=Uint32Array.of(432,543);
  for(const change of [r=>r.authority++,r=>r.table[0]^=1,r=>r.table=r.table.slice(1),
      r=>r.seal=viewAddress(kappa(r.table),'other',0,4,'expert-catalog',raw.byteLength)]){
    const {pool,run}=fixture(raw.byteLength,async(...args)=>{
      const r=await experts(raw)(...args);
      change(r);
      return r;
    },assert.fail);
    await assert.rejects(run([0],[1,0]),/dictionary/);
    assert.equal(pool.stats().operandReservedBytes,0);
    assert.equal(pool.stats().poolLiveBytes,0);
  }
});

test('an oversized group rejects before transport without displacing its resident dependency',async t=>{
  const raw=Uint32Array.of(178,203,441);
  const read=experts(raw);
  let opened=false;
  const {pool,run,words}=fixture(raw.byteLength-raw.BYTES_PER_ELEMENT,async(...args)=>{
    const response=await read(...args);
    if(opened)delete response.source;
    opened=true;
    return response;
  });
  const calls=t.mock.method(Blob.prototype,'arrayBuffer');
  await run([0],[1,0,0]);
  const first=words[0],charged=pool.stats().operandReservedBytes;
  await assert.rejects(run([0,4,8],[1,1,1]),/Insufficient residency/);
  assert.equal(calls.mock.callCount(),1);
  assert.equal(words[0],first);
  assert.equal(words[first/4],raw[0]);
  assert.equal(pool.stats().poolLiveBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(pool.stats().operandReservedBytes,charged);
  assert.equal(pool.stats().operandDrains,1);
});

import {receipts} from '../tools/pins/receipts.mjs';
import {dictionary} from '../tools/pins/dictionary.mjs';

test('the shared producer exposes both requested ports with their joint grant',()=>{
  const {manifest,grants}=dictionary().record;
  assert.equal(manifest.steps.length,1);
  const [producer]=manifest.steps;
  assert.deepEqual(producer.results,manifest.outputs);
  assert.deepEqual(producer.indices,[0,1]);
  assert.deepEqual(grants.invokes,['leaf','viewAddress']);
  assert.deepEqual(grants.reads,['table','ordinal','name','offset','stride']);
});

test('a transferred table cannot supersede the independently scoped page confirmation',async()=>{
  const raw=Uint32Array.of(301,301,212);
  const {source,table}=await experts(raw)('projection',[0],4);
  const tensor={start:0,stride:4,end:source.size,bytes:source.size,retention:2,pack:()=>table,
    leaf:i=>kappa(new Uint8Array(raw.buffer,i*4,4))};
  const page=()=>receipts({routingWidth:2,workspaceBytes:8},{
    resolve(t,name,offset,stride,role){
      const payload=t.leaf(offset/stride);
      return {payload,view:viewAddress(payload,name,offset,stride,role)};
    }
  },(dimension,limit,n)=>assert(n<=limit),kappa,viewAddress);
  const owner=page();
  const {frame:issued,pending}=owner.open(tensor,'projection',source,[0,4],4);
  const transferred=structuredClone({...issued,lanes:1},{transfer:[issued.table.buffer]});
  assert.equal(table.byteLength,0);
  assert.throws(()=>owner.open(tensor,'projection',source,[0],4),/authority/);
  assert.throws(()=>owner.accept(pending,{authority:0,offsets:[4,0]},4),/opening/);
  const log=[];
  const {run,pool}=fixture(8,async()=>transferred,proof=>log.push(proof));
  await run([0,4],[1,1,0]);
  assert.equal(transferred.table.byteLength,0);
  assert.throws(()=>page().accept(null,log[0].selection,4),/receipt/);
  const first=owner.accept(pending,log[0].selection,4);
  assert.deepEqual(first.views,log[0].views);
  assert.notEqual(first.views[0],first.views[1]);
  assert.equal(first.keys.size,1);
  await run([8],[0,0,1]);
  assert.deepEqual(owner.accept(null,log[1].selection,4).views,log[1].views);
  for(const offsets of [[1],[12],[0,0],[0,4,8],[]])
    assert.throws(()=>owner.accept(null,{authority:0,offsets},4));
  assert.throws(()=>owner.accept(null,log[1].selection,8),/receipt/);
  pool.unlock();
  assert.equal(pool.stats().dictionaryTransfers,1);
});

test('a sparse selection verifies only its own bytes and isolates a later failed leaf',async()=>{
  const raw=Uint32Array.of(77,99);
  const response=await experts(raw)('projection',[0],4);
  response.source=new Blob([Uint32Array.of(raw[0],0)]);
  const log=[];
  const {pool,run,words}=fixture(raw.byteLength,async()=>response,r=>log.push(r));
  await run([0],[1,0]);
  assert.equal(words[words[0]/4],raw[0]);
  assert.equal(pool.stats().operandReservedBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(pool.stats().poolLiveBytes,raw.BYTES_PER_ELEMENT);
  await assert.rejects(run([4],[0,1]),/identity mismatch/);
  assert.equal(log.length,1);
  const closed=pool.stats();
  assert.equal(closed.operandAbandonedBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(closed.operandDrains,closed.operandPins);
  assert.equal(closed.poolLiveBytes,raw.BYTES_PER_ELEMENT);
  assert.equal(words[words[0]/4],raw[0]);
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('every nonempty ordered subset projects the same coordinates before and after retirement',async()=>{
  const raw=Uint32Array.of(11,17,11);
  const stride=raw.BYTES_PER_ELEMENT;
  const expected=Array.from(raw.keys(),i=>{
    const payload=kappa(new Uint8Array(raw.buffer,i*stride,stride));
    return {payload,view:viewAddress(payload,'projection',i*stride,stride,'expert')};
  });
  const log=[];
  const {pool,words,run}=fixture(raw.byteLength,experts(raw),r=>log.push(r));
  for(let mask=1;mask<2**raw.length;mask++){
    const route=Array.from(raw.keys(),i=>(mask>>i)&1);
    const used=Array.from(raw.keys()).filter(i=>route[i]);
    const offsets=used.map(i=>i*stride);
    await run(offsets,route);
    const result=log.at(-1);
    assert.deepEqual(result.selection.offsets,offsets);
    assert.deepEqual(result.views,used.map(i=>expected[i].view));
    assert.deepEqual(result.operands,used.map(i=>expected[i].payload));
    assert.deepEqual(used.map((_,i)=>words[words[i]/stride]),used.map(i=>raw[i]));
    assert.equal(pool.stats().poolLiveBytes,stride*new Set(result.operands).size);
    pool.unlock();
    pool.resize(0);
    pool.resize(raw.byteLength);
  }
  assert.equal(pool.stats().dictionaryTransfers,1);
  assert.equal(pool.stats().dictionaryReuses,log.length-1);
});

import {resolver} from '../tools/pins/resolve.mjs';
import catalog from '../prism/experts.json' with {type:'json'};

test('compiled projection agrees with every coordinate in the admitted catalog',()=>{
  const {source,record}=dictionary();
  const project=Function('leaf','viewAddress','return ('+source+')');
  const local=resolver(record,project);
  let bytes=0;
  for(const [shard,{entries}] of catalog.shards.entries())for(const {start,stride,leaves} of entries){
    const table=Buffer.from(leaves,'base64');
    const units=table.length/record.width;
    assert(Number.isSafeInteger(units));
    const offsets=Array.from({length:units},(_,i)=>start+stride*i);
    const name=String(shard);
    const {frames}=local.select({start,length:units*stride,retention:units,table},offsets,name,stride,true);
    const hex=table.toString('hex');
    for(const [i,offset] of offsets.entries()){
      const payload=record.prefix+hex.slice(i*record.width*2,(i+1)*record.width*2);
      assert.equal(frames[i].payload,payload);
      assert.equal(frames[i].view,viewAddress(payload,name,offset,stride,'expert'));
    }
    bytes+=table.length;
  }
  assert.equal(bytes,record.bytes);
});

import {verification} from '../tools/pins/lanes.mjs';
import {payloadReady as ownerReady} from '../src/prism/payload.mjs';
await ownerReady;

function ports(){
  const waiting=[],all=[];
  function create(){
    const lane={
      postMessage(job,transfer){
        const {id,bytes}=structuredClone(job,{transfer});
        assert.equal(job.bytes.byteLength,0);
        waiting.push(({...overrides}={})=>{
          const payload=kappa(bytes);
          const data=structuredClone({id,bytes,payload,micros:0,...overrides},{transfer:[bytes.buffer]});
          assert.equal(bytes.byteLength,0);
          lane.onmessage({data});
        });
      },
      terminate(){lane.dead=true;}
    };
    all.push(lane);
    return lane;
  }
  return {waiting,all,create};
}

test('verification is bounded by both the grant and distinct unverified publications',async()=>{
  const inputs=[17,21,11,97].map(x=>Uint8Array.of(x));
  for(let capacity=1;capacity<=inputs.length+1;++capacity){
    const {waiting,all,create}=ports();
    const team=verification(create);
    assert.throws(()=>team.batch(1),/grant/);
    team.admit(capacity);
    assert.throws(()=>team.admit(capacity+1),/grant/);
    const check=team.batch(inputs.length);
    const pending=inputs.map(bytes=>check(kappa(bytes),bytes.slice()));
    assert.equal(all.length,Math.min(inputs.length,capacity)-1);
    for(const respond of waiting.reverse())respond();
    const receipts=await Promise.all(pending);
    assert.deepEqual(receipts.map(r=>r.bytes),inputs);
    assert.equal(team.stats.proofJobs,inputs.length);
    assert.equal(team.stats.proofBytes,team.stats.proofReturnBytes);
    assert.equal(team.stats.proofTransfers,all.length);
    assert.equal(team.stats.proofReturns,all.length);
    await assert.rejects(check(kappa(inputs[0]),inputs[0]),/Undisclosed/);
  }
});

test('invalid or lost transfer receipts reject every pending lane and end admission',async()=>{
  for(const refuse of [
    p=>p.waiting[0]({id:0}),
    p=>p.waiting[0]({micros:NaN}),
    p=>p.waiting[0]({bytes:new Uint8Array(0)}),
    p=>p.all[0].onerror(),
    p=>p.all[1].onmessageerror()
  ]){
    const p=ports();
    const team=verification(p.create);
    team.admit(3);
    const check=team.batch(3);
    const bytes=Uint8Array.of(5);
    const pending=Promise.allSettled([check(kappa(bytes),bytes.slice()),check(kappa(bytes),bytes.slice())]);
    refuse(p);
    assert.deepEqual((await pending).map(r=>r.status),['rejected','rejected']);
    assert(p.all.every(lane=>lane.dead));
    assert.throws(()=>team.batch(1),/verification/i);
  }
});

test('a lane can only return the payload identity requested on its port',async()=>{
  const p=ports(),team=verification(p.create);
  team.admit(2);
  const bytes=Uint8Array.of(9);
  const check=team.batch(2);
  const pending=check(kappa(bytes),bytes.slice());
  p.waiting.shift()({payload:kappa(Uint8Array.of(8))});
  await assert.rejects(pending,/identity mismatch/);
});

test('the emitted worker drains private grants before a failed verification can escape',async()=>{
  for(const fault of [false,true]){
    const sent=Promise.withResolvers(),log=[];
    const p=ports();
    const host=Function('Worker',generated+';return PrismFrame;')(class {
      constructor(){
        const port=p.create();
        const send=port.postMessage;
        port.postMessage=(...args)=>{send(...args);sent.resolve();};
        return port;
      }
    });
    await host.payloadReady;
    const raw=Uint32Array.of(81,26);
    const {run,words,pool}=fixture(raw.byteLength,async(...args)=>({
      ...await experts(raw)(...args),lanes:raw.length
    }),value=>log.push(value),host);
    const pending=run([0,4],[1,1]);
    await sent.promise;
    assert.equal(pool.stats().operandReservedBytes,raw.byteLength);
    assert.equal(pool.stats().operandCommittedBytes,0);
    assert.equal(pool.stats().operandPins,0);
    assert.deepEqual([...words.subarray(0,2)],[0,0]);
    assert.throws(()=>pool.unlock(),/lease/);
    if(fault){
      p.waiting[0]({id:0});
      await assert.rejects(pending,/verification receipt/);
      assert.equal(pool.stats().operandAbandonedBytes,raw.byteLength);
      assert.equal(pool.stats().poolLiveBytes,0);
      assert.equal(log.length,0);
      assert.deepEqual([...words.subarray(0,2)],[0,0]);
    }else{
      p.waiting[0]();
      await pending;
      assert.deepEqual([...words.subarray(0,2)].map(ptr=>words[ptr/4]),[...raw]);
      assert.equal(log.length,1);
      assert.equal(pool.stats().operandCommittedBytes,raw.byteLength);
      assert.equal(pool.stats().proofReturns,1);
    }
    pool.unlock();
    pool.resize(0);
  }
});
