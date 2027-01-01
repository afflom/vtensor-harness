import test from 'node:test';
import assert from 'node:assert/strict';
import {transport} from '../tools/ready/transport.mjs';
import {prelude} from '../tools/ready/lower.mjs';
import {guest} from '../tools/pins/owner.mjs';
import {program} from '../tools/pins/program.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
const artifact=program();
const decide=guest(artifact.record,Buffer.from(artifact.encoded,'base64'),artifact.record.wasm);
const worker=Function(await prelude()+';return PrismFrame;')();
await worker.payloadReady;

test('the disclosed nonempty route uses only its transport grant and shares exact payloads',async()=>{
  const source={source:new Blob([Uint8Array.of(0,1,2,2,3,4)]),start:13,length:6,retention:3,capacity:3};
  const keys=[0,1,2,2,3,4],events=[];
  const stage=transport(decide,(_,i)=>keys[i],blob=>{events.push(blob);return blob.arrayBuffer();});
  const route=[2,0,1,1,2,1];
  stage.extend(source,route,[13],1,new Set([3]));
  assert.equal(events.length,1);
  assert.equal(stage.stats.transportColumns,2);
  assert(!stage.match({...source},new Map([[2,{relative:2}]])));
  assert(stage.match(source,new Map([[2,{relative:2}]])));
  assert.deepEqual(await stage.consume(source,2,{relative:2},1),Uint8Array.of(2));
  assert.equal(stage.pending,0);
  assert.equal(stage.stats.joinedBytes,1);
  assert.throws(()=>stage.extend({...source,capacity:2},route,[13],1,new Set()),/capacity/);
});
test('a rejected future read propagates once without retry or publication',async()=>{
  let calls=0;
  const source={source:new Blob(['ab']),start:0,length:2,retention:1,capacity:1};
  const stage=transport(decide,(_,i)=>i,async()=>{calls++;throw Error('Lost source');});
  stage.extend(source,[1,1],[0],1,new Set());
  await assert.rejects(stage.consume(source,1,{relative:1},1),/Lost source/);
  assert.equal(calls,1);
  assert.equal(stage.pending,0);
});
test('withdrawal drains outstanding transport before reuse',async()=>{
  const gate=Promise.withResolvers();
  const source={source:new Blob(['ab']),start:0,length:2,retention:1,capacity:1};
  const stage=transport(decide,(_,i)=>i,()=>gate.promise);
  stage.extend(source,[1,1],[0],1,new Set());
  const done=stage.withdraw();
  assert.equal(stage.stats.withdrawnBytes,0);
  gate.resolve(new ArrayBuffer(1));
  await done;
  assert.equal(stage.stats.withdrawnBytes,1);
  assert.equal(stage.pending,0);
});
function oneSlot(corrupt){
  const values=Uint32Array.of(8,9,10);
  const stride=values.BYTES_PER_ELEMENT;
  const table=new Uint8Array(Buffer.concat(Array.from(values.keys(),i=>
    Buffer.from(kappa(new Uint8Array(values.buffer,i*stride,stride)).split(':')[1],'hex'))));
  if(corrupt)values[1]++;
  const source=new Blob([values]),start=0,length=source.size;
  const read=async name=>({lanes:1,source,start,length,retention:1,capacity:stride,authority:0,table,
    seal:viewAddress(kappa(table),name,start,stride,'expert-catalog',length)});
  const heap=new Uint8Array(new SharedArrayBuffer(64)),words=new Uint32Array(heap.buffer);
  const {pool}=worker.cellStore();
  let charged=false;
  pool.bind(bytes=>{assert(!charged);assert.equal(bytes,stride);charged=true;return heap.length-stride;},
    ()=>{assert(charged);charged=false;},()=>heap);
  pool.resize(stride);
  const receipts=[];
  const gather=worker.tensorGather(read,value=>receipts.push(value),pool);
  const use=i=>gather('operand',0,[i*stride],stride,'expert',()=>heap,i*stride,[1,2,3]);
  return {use,receipts,words,pool};
}
test('a one-slot provider can prepare the next source while the preceding reader holds the only placement',async()=>{
  const {use,receipts,words,pool}=oneSlot(false);
  for(const [i,value] of [8,9,10].entries()){
    await use(i);
    assert.equal(words[words[i]/4],value);
    assert.equal(pool.stats().poolLiveBytes,4);
    assert.equal(pool.stats().operandPins-pool.stats().operandDrains,1);
  }
  pool.unlock();
  const s=pool.stats();
  assert.equal(receipts.length,3);
  assert.equal(s.joinedBytes,8);
  assert.equal(s.transportColumns,6);
  assert.equal(s.operandDrains,3);
  assert.equal(s.operandPlacedBytes,12);
  assert.equal(s.operandCommittedBytes,12);
});
test('a corrupt issued leaf cannot publish a descriptor from its private destination',async()=>{
  const {use,receipts,words,pool}=oneSlot(true);
  await use(0);
  await assert.rejects(use(1),/identity mismatch/);
  assert.equal(receipts.length,1);
  assert.equal(words[1],0);
  assert.equal(pool.stats().operandAbandonedBytes,4);
  assert.equal(pool.stats().operandCommittedBytes,4);
  assert.equal(pool.stats().poolLiveBytes,0);
});

// Exercise the same generated owner as Chromium, with observable delivery
// order and damaged receipts at the worker boundary.
test('private shared proof and transport proof bind the right ports and drain on mismatch',async()=>{
  const compiled=await prelude();
  for(const fault of ['none','nonce','offset','payload','size']){
    const log=[];
    const host=Function('Worker',compiled+';return PrismFrame;')(class {
      postMessage({id,bytes,source}){
        if(source){
          log.push('source');
          source.arrayBuffer().then(buffer=>{
            const payload=kappa(new Uint8Array(buffer));
            if(fault==='payload')return this.onmessage({data:{id,buffer,payload:kappa(new Uint8Array()),micros:0}});
            this.onmessage({data:{id,buffer:fault==='size'?buffer.slice(1):buffer,payload,micros:0}});
          });
        }else{
          log.push('shared');
          assert(bytes.buffer instanceof SharedArrayBuffer);
          setImmediate(()=>this.onmessage({data:{id:fault==='nonce'?0:id,offset:fault==='offset'?0:bytes.byteOffset,
            size:bytes.length,micros:0,payload:kappa(bytes)}}));
        }
      }
      terminate(){}
    });
    await host.payloadReady;
    const raw=Uint32Array.of(5,7,11,13);
    const table=new Uint8Array(Buffer.concat([...raw.keys()].map(i=>Buffer.from(
      kappa(new Uint8Array(raw.buffer,i*4,4)).split(':')[1],'hex'))));
    const heap=new Uint8Array(new SharedArrayBuffer(128)),words=new Uint32Array(heap.buffer);
    const {pool}=host.cellStore();
    let cursor=64;
    pool.bind(bytes=>{cursor+=bytes;return cursor-bytes;},()=>{},()=>heap);
    pool.resize(raw.byteLength);
    const receipts=[];
    const gather=host.tensorGather(async name=>({lanes:2,source:new Blob([raw]),start:0,length:raw.byteLength,
      retention:2,capacity:8,authority:0,table,seal:viewAddress(kappa(table),name,0,4,'expert-catalog',raw.byteLength)}),
      row=>receipts.push(row),pool);
    const use=base=>gather('test',0,[base,base+4],4,'expert',()=>heap,base,[1,1,1,1]);
    if(fault==='nonce'||fault==='offset'){
      await assert.rejects(use(0),/verification receipt/);
      assert.equal(receipts.length,0);
      assert.equal(pool.stats().operandAbandonedBytes,8);
    }else{
      await use(0);
      assert.deepEqual(log,['shared','source']);
      if(fault==='none'){
        await use(8);
        assert.deepEqual([...words.slice(0,4)].map(ptr=>words[ptr/4]),[...raw]);
        assert.equal(pool.stats().concurrentProofJobs,1);
        assert.equal(pool.stats().proofJobs,4);
        assert.equal(receipts.length,2);
      }else{
        await assert.rejects(use(8),/Invalid concurrent proof/);
        assert.equal(words[2],0);
        assert.equal(receipts.length,1);
      }
    }
    pool.unlock();
    assert.equal(pool.stats().operandPins,pool.stats().operandDrains);
  }
});
