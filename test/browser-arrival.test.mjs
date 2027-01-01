import assert from 'node:assert/strict';
import test from 'node:test';
import {prelude,transportSource} from '../tools/arrival/lower.mjs';
import {prelude as incumbent} from '../tools/joins/lower.mjs';
import {program} from '../tools/pins/program.mjs';
import {guest} from '../tools/pins/owner.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {build} from 'esbuild';
import {resolve} from 'node:path';

const artifact=program();
const decide=guest(artifact.record,Buffer.from(artifact.encoded,'base64'),artifact.record.wasm);
const compiled=await prelude();
const {outputFiles}=await build({stdin:{contents:transportSource(),resolveDir:resolve('tools/ready')},
  bundle:true,format:'iife',globalName:'prepared',write:false});
const {transport}=Function(outputFiles[0].text+';return prepared;')();

function prepare(task){
  const stage=transport(decide,(_,i)=>String(i));
  const source={source:new Blob(['abc']),start:0,length:3,retention:2,capacity:2,proofs:new Map(),spare:0};
  const spans=new Map([['1',{relative:1}],['2',{relative:2}]]);
  stage.extend(source,[1,1,1],[0],1,new Set(),{available:()=>1,prepare:()=>task});
  return {source,spans,stage};
}
test('an unresolved delegated proof consumes neither a second proof grant nor publication authority',async()=>{
  const gate=Promise.withResolvers();
  const {source,spans,stage}=prepare(gate.promise);
  assert.equal(stage.match(source,spans),true);
  assert.equal(stage.residual(spans),1);
  const work=stage.consume(source,'1',spans.get('1'),1);
  assert.equal(spans.get('1').verified,undefined);
  const bytes=await stage.consume(source,'2',spans.get('2'),1);
  assert.equal(bytes[0],'c'.charCodeAt(0));
  gate.resolve({buffer:new ArrayBuffer(1)});
  await assert.rejects(work,/Incomplete delegated verification/);
  assert.equal(spans.get('1').verified,undefined);
});
test('withdrawal clears the ownership relation before re-admission',async()=>{
  const {source,spans,stage}=prepare(Promise.resolve({verified:'1',buffer:new ArrayBuffer(1)}));
  assert.equal(stage.match({...source},spans),false);
  await stage.withdraw();
  assert.equal(stage.residual(spans),spans.size);
  assert.equal(stage.stats.delegatedJobs,0);
  assert.equal(stage.stats.withdrawnBytes,2);
});
test('a held proof and a delegated proof cannot both own one coordinate',async()=>{
  const {source,spans,stage}=prepare(Promise.resolve({verified:'1',buffer:new ArrayBuffer(1)}));
  spans.get('1').proof={};
  assert(stage.match(source,spans));
  assert.throws(()=>stage.residual(spans),/Duplicate verification owner/);
  await stage.withdraw();
});

// Exercise the same two chunks on both emitted workers. Complete the
// delegated proof first, last, or with a corrupted receipt.
async function execute(code,order){
  const calls=[];
  const gate=Promise.withResolvers(),returned=Promise.withResolvers();
  const host=Function('Worker',code+';return PrismFrame;')(class {
    async postMessage({id,bytes,source}){
      if(!source){
        calls.push('placed');
        const response={id,offset:bytes.byteOffset,size:bytes.length,micros:0,payload:kappa(bytes)};
        queueMicrotask(()=>this.onmessage({data:response}));
        return;
      }
      calls.push('ahead');
      const buffer=await source.arrayBuffer();
      if(order==='last')await gate.promise;
      const payload=kappa(order==='corrupt'?new Uint8Array():new Uint8Array(buffer));
      this.onmessage({data:{id,payload,buffer,micros:0}});
      returned.resolve();
    }
    terminate(){}
  });
  await host.payloadReady;
  const raw=Uint32Array.of(5,7,11,13),stride=raw.BYTES_PER_ELEMENT;
  const source=new Blob([raw]);
  const table=new Uint8Array(Buffer.concat([...raw.keys()].map(i=>Buffer.from(
    kappa(new Uint8Array(raw.buffer,i*stride,stride)).split(':')[1],'hex'))));
  const heap=new Uint8Array(new SharedArrayBuffer(128)),words=new Uint32Array(heap.buffer);
  const {pool}=host.cellStore();
  let cursor=raw.byteLength;
  pool.bind(bytes=>{cursor+=bytes;return cursor-bytes;},()=>{},()=>heap);
  pool.resize(raw.byteLength);
  const receipts=[];
  const gather=host.tensorGather(async name=>({lanes:2,spare:0,source,start:0,length:source.size,
    retention:2,capacity:2*stride,authority:0,table,seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',source.size)}),
    row=>receipts.push(row),pool);
  const use=base=>gather('test',0,[base,base+stride],stride,'expert',()=>heap,base,[1,1,1,1]);
  await use(0);
  if(order!=='last')await returned.promise;
  const next=use(2*stride);
  if(order==='last'){
    await new Promise(setImmediate);
    assert.equal(receipts.length,1);
    assert.equal(words[2],0);
    gate.resolve();
  }
  if(order==='corrupt'){
    await assert.rejects(next,/Invalid concurrent proof/);
    assert.equal(words[2],0);
    assert.equal(receipts.length,1);
  }else{
    await next;
    assert.deepEqual([...words.slice(0,4)].map(ptr=>words[ptr/stride]),[...raw]);
    assert.equal(pool.stats().proofJobs,raw.length);
    assert.equal(receipts.length,2);
  }
  pool.unlock();
  const stats=pool.stats();
  assert.equal(stats.operandPins,stats.operandDrains);
  return {calls,stats};
}
test('generated owner avoids the incumbent extra round trip regardless of proof order',async()=>{
  assert.deepEqual((await execute(await incumbent(),'first')).calls,['placed','ahead','placed']);
  for(const order of ['first','last']){
    const {calls,stats}=await execute(compiled,order);
    assert.deepEqual(calls,['placed','ahead']);
    assert.equal(stats.delegatedJobs,1);
    assert.equal(stats.residualJobs,3);
    assert.equal(stats.preparedEdges,1);
  }
});
test('a corrupt proof cannot commit even when it arrives before the descriptor',async()=>{
  await execute(compiled,'corrupt');
});

import {prelude as firstUse,transportSource as combined} from '../tools/arrival/first/lower.mjs';

test('first-use grant is the intersection of missing identities, unclaimed reads and free peers',async()=>{
  const {outputFiles}=await build({stdin:{contents:combined(),resolveDir:resolve('tools/ready')},
    bundle:true,format:'iife',globalName:'eligible',write:false});
  const {transport}=Function(outputFiles[0].text+';return eligible;')();
  const reader=()=>{};
  // Enumerate every subset of the disclosed proof set and every capacity
  // from owner-only through more free peers than demanded operands.
  const keys=['a','b','c','d'];
  for(let mask=0;mask<2**keys.length;mask++)for(let peers=0;peers<=keys.length;peers++){
    const spans=new Map(keys.map((k,i)=>[k,{proof:Boolean(mask&(1<<i))}]));
    const stage=transport(decide,()=>{throw Error('undeclared read');});
    const unpaid=[...spans.values()].filter(span=>!span.proof);
    const residual=stage.residual(spans,{free:()=>peers,prepare:reader});
    const actual=unpaid.filter(span=>span.reader===reader);
    assert.equal(actual.length,Math.min(peers,Math.max(0,unpaid.length-1)));
    assert.equal(actual.length+residual,unpaid.length);
    assert(![...spans.values()].some(span=>span.reader&&span.proof));
  }
  const source={source:new Blob(['abc']),start:0,length:3,retention:1,capacity:1,proofs:new Map(),spare:0};
  const stage=transport(decide,(_,i)=>String(i));
  stage.extend(source,[1,1,1],[0],1,new Set(),{available:()=>0});
  const spans=new Map([['1',{relative:1}],['2',{relative:2}]]);
  assert(stage.match(source,spans));
  assert.equal(stage.residual(spans,{free:()=>1,prepare:reader}),2);
  assert(![...spans.values()].some(x=>x.reader));
  await stage.withdraw();
});

test('the complete worker places a first encounter once and rejects damaged transferable evidence',async()=>{
  const code=await firstUse();
  for(const fault of ['none','nonce','size','digest','abort']){
    const jobs=[];
    const host=Function('Worker',code+';return PrismFrame;')(class {
      async postMessage({id,source,bytes}){
        // An earlier reader can free its lane before the remaining
        // arrivals publish. It may then verify a placed span in situ.
        if(!source){
          assert(bytes.buffer instanceof SharedArrayBuffer);
          const data={id,payload:kappa(bytes),micros:0,size:bytes.length,offset:bytes.byteOffset};
          queueMicrotask(()=>this.onmessage({data}));
          return;
        }
        jobs.push(source);
        const buffer=await source.arrayBuffer();
        if(fault==='abort')return this.onerror();
        const payload=kappa(fault==='digest'?new Uint8Array():new Uint8Array(buffer));
        this.onmessage({data:{id:fault==='nonce'?0:id,buffer:fault==='size'?buffer.slice(1):buffer,payload,micros:0}});
      }
      terminate(){}
    });
    await host.payloadReady;
    const raw=Uint32Array.of(17,19,23),stride=raw.BYTES_PER_ELEMENT;
    const table=new Uint8Array(Buffer.concat([...raw.keys()].map(i=>Buffer.from(
      kappa(new Uint8Array(raw.buffer,i*stride,stride)).split(':')[1],'hex'))));
    const heap=new Uint8Array(new SharedArrayBuffer(128)),words=new Uint32Array(heap.buffer);
    const {pool}=host.cellStore();
    let cursor=raw.byteLength;
    pool.bind(bytes=>{cursor+=bytes;return cursor-bytes;},()=>{},()=>heap);
    pool.resize(raw.byteLength);
    const receipts=[];
    const gather=host.tensorGather(async name=>({lanes:raw.length,spare:0,source:new Blob([raw]),start:0,
      length:raw.byteLength,retention:raw.length,capacity:raw.byteLength,authority:0,table,
      seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',raw.byteLength)}),r=>receipts.push(r),pool);
    const work=gather('first',0,[0,stride,2*stride],stride,'expert',()=>heap,0,[2,1,2]);
    if(fault==='none'){
      await work;
      assert.equal(receipts.length,1);
      assert.deepEqual([...words.slice(0,raw.length)].map(ptr=>words[ptr/stride]),[...raw]);
      const s=pool.stats();
      assert.equal(s.firstJobs,raw.length-1);
      assert.equal(s.residualJobs,1);
      assert.equal(s.proofJobs,raw.length);
      assert.equal(s.firstBytes,stride*s.firstJobs);
      assert.equal(s.operandCommittedBytes,raw.byteLength);
      assert.equal(s.transportColumns,5);
    }else{
      await assert.rejects(work,/Invalid concurrent proof|Verification lane failed/);
      assert.equal(receipts.length,0);
      assert.equal(pool.stats().operandAbandonedBytes,raw.byteLength);
      assert.equal(pool.stats().poolLiveBytes,0);
      assert(words.slice(0,raw.length).every(x=>!x));
    }
    assert.equal(jobs.length,raw.length-1);
    pool.unlock();
  }
});
