import test from 'node:test';
import assert from 'node:assert/strict';
import {lanes} from '../tools/attest/lanes.mjs';
function owner(){
  const workers=[],reads=[];
  const local=(blob,key,verify)=>{reads.push({blob,key,verify});return {key};};
  const team=lanes('',local,()=>{
    const lane={postMessage(task){assert(!this.task);this.task=task;},
      reply(props={}){
        const {blob,key}=this.task;
        delete this.task;
        this.onmessage({data:{key,hashMicros:1,readMicros:2,bytes:new Uint8Array(blob.size),...props}});
      },
      terminate(){this.done=true;}};
    workers.push(lane);
    return lane;
  });
  const ready=async n=>{
    const bound=team.activate(n);
    for(const lane of workers)lane.onmessage({data:{ready:true}});
    await bound;
  };
  return {workers,reads,team,ready};
}
const leaf=new Blob(['verified extent']);
test('activation allocates only the granted additional lanes and sends no model bytes',async()=>{
  for(const n of [1,2,3,8]){
    const {workers,team,reads,ready}=owner();
    await assert.rejects(team.consume(leaf,'key',true));
    await ready(n);
    assert.equal(workers.length,n-1);
    assert(workers.every(w=>w.task===undefined));
    assert.deepEqual(reads,[]);
    await team.consume(leaf,'proof',false);
    const wave=Array.from({length:n},(_,i)=>team.consume(leaf,i,true));
    for(const worker of workers.toReversed())worker.reply();
    assert.deepEqual((await Promise.all(wave)).map(r=>r.key),wave.map((_,i)=>i));
    assert.deepEqual(reads.map(r=>r.key),['proof',n-1]);
    await assert.rejects(team.activate(n));
    team.close();
    assert(workers.every(w=>w.done));
    await assert.rejects(team.consume(leaf,'key',true));
  }
});
test('no malformed, failed or cancelled verification may migrate to a different lane',async()=>{
  for(const fail of [w=>w.onerror(),w=>w.onmessageerror(),w=>w.reply({key:'wrong'}),
    w=>w.reply({bytes:new Uint8Array()}),w=>w.reply({hashMicros:-1}),
    w=>w.reply({error:'wrong proof'}),(_,t)=>t.close()]){
    const {workers,team,reads,ready}=owner();
    await ready(3);
    const jobs=['left','right'].map(k=>team.consume(leaf,k,true));
    fail(workers[0],team);
    const settled=await Promise.allSettled(jobs);
    assert(settled.every(r=>r.status==='rejected'));
    assert(workers.every(w=>w.done));
    assert.deepEqual(reads,[]);
    await assert.rejects(team.consume(leaf,'key',false));
  }
});
test('incomplete activation cannot issue a read or leak a worker',async()=>{
  for(const n of [0,undefined,NaN,0.5])await assert.rejects(owner().ready(n));
  const {workers,team}=owner();
  const start=team.activate(3);
  workers[0].onerror();
  await assert.rejects(start);
  assert(workers.every(w=>w.done));
});

import {Worker} from 'node:worker_threads';
import {resolveObjectURL} from 'node:buffer';
import {pathToFileURL} from 'node:url';
import {lower} from '../tools/attest/lower.mjs';
import {fixturePool} from '../tools/fixture-pool.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

// Exercise the generated browser program over real transferable buffers.
// The adapter supplies only the two Worker messaging interfaces in Node.
class Lane {
  constructor(url){
    this.open=resolveObjectURL(url).text().then(program=>{
      const script=`import {parentPort} from 'node:worker_threads';
        globalThis.self=globalThis;
        globalThis.postMessage=(...args)=>parentPort.postMessage(...args);
        parentPort.on('message',data=>self.onmessage({data}));\n`+program;
      const worker=new Worker(new URL('data:text/javascript;base64,'+Buffer.from(script).toString('base64')));
      worker.on('message',data=>this.onmessage({data}));
      worker.on('error',e=>this.onerror(e));
      return worker;
    });
  }
  postMessage(task){this.open.then(w=>w.postMessage(task));}
  terminate(){this.open.then(w=>w.terminate());}
}
test('generated SIMD readers join before publishing and restore from the original proof',async t=>{
  const old=globalThis.Worker;
  globalThis.Worker=Lane;
  t.after(()=>{if(old===undefined)delete globalThis.Worker;else globalThis.Worker=old;});
  const source=lower().replaceAll("from './","from '"+pathToFileURL('src/prism/').href);
  const size=Uint32Array.BYTES_PER_ELEMENT,parts=[1,2,3,4].map(x=>new Uint8Array(size).fill(x));
  for(const bad of [null,0,1]){
    const mod=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+bad);
    const blob=new Blob(parts),confirmed=[];
    const {pool,heap,refs,view}=fixturePool(2*size,2);
    let opened=false;
    try{
      await mod.activate(2);
      const gather=mod.tensorGather(async(name,offsets,stride,role)=>{
        const frames=offsets.map(at=>{
          const i=at/stride,payload=kappa(i===bad?new Uint8Array(stride):parts[i]);
          return {payload,view:viewAddress(payload,name,at,stride,role)};
        });
        const source=opened?undefined:blob;
        opened=true;
        return {source,start:0,length:blob.size,retention:2,frames};
      },r=>confirmed.push(r),pool);
      const run=i=>gather('operand',0,[i*size,(i+1)*size],size,'expert',()=>heap,0);
      if(bad!==null){
        await assert.rejects(run(0),/identity mismatch/);
        assert.deepEqual([...refs],[0,0]);
        assert.equal(confirmed.length,0);
        assert.equal(pool.stats().poolLiveBytes,0);
      }else{
        for(const i of [0,2,0]){
          await run(i);
          assert.deepEqual(view(0,size),parts[i]);
          assert.deepEqual(view(1,size),parts[i+1]);
        }
        assert.deepEqual(confirmed.map(r=>r.materialized.verified.length),[2,2,0]);
      }
    }finally{mod.close();}
  }
});

test('admission prices every verifier and rejects changed inputs or numerical outputs',async()=>{
  const {compare,verify}=await import('../tools/attest/verify.mjs');
  const {readFileSync}=await import('node:fs');
  const {samples,candidate}=JSON.parse(readFileSync('prism/attest/measurements.json'));
  const observed=compare(samples,candidate);
  assert(observed.pairs.some(p=>p.reverse)&&observed.pairs.some(p=>!p.reverse));
  for(const mutate of [
    a=>a[0].verificationBytes--,
    a=>a[0].usage.cached++,
    a=>a[0].scores[0][1][0][1]++,
    a=>a[0].wallMs=0,
    a=>a[1].firstVerifyBytes--,
    a=>a.pop()
  ]){
    const copy=structuredClone(samples);
    mutate(copy);
    assert.throws(()=>compare(copy,candidate));
  }
  assert(await verify('prism/attest'));
});
