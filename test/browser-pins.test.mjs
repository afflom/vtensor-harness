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

function fixture(capacity,read,confirm=()=>{}){
  const heap=new Uint8Array(new SharedArrayBuffer(128+capacity));
  const {pool}=worker.cellStore();
  let cursor=128;
  pool.bind(n=>{const p=cursor;cursor+=n;assert(cursor<=heap.length);return p;},p=>{assert.equal(p,128);assert.equal(cursor,heap.length);cursor=p;},()=>heap);
  pool.resize(capacity);
  const gather=worker.tensorGather(read,confirm,pool);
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
      const payload=kappa(new Uint8Array(raw.buffer,0,stride));
      return {source:new Blob([raw]),start:0,length:raw.byteLength,retention:1,
        projection:{family:'layer',index:0,consumers:1},
        frames:[{payload,view:viewAddress(payload,name,0,stride,role)}]};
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
