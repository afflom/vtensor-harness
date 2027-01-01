import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {prelude} from '../tools/leaf-join/lower.mjs';
import {frontierPlan} from '../tools/leaf-join/frontier.mjs';
import {receiptBytes,state} from '../tools/direct/shared.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const compiled=await prelude();
const raw=Uint32Array.of(5,7,11,13),stride=raw.BYTES_PER_ELEMENT;
const source=new Blob([raw]);
const addresses=[...raw.keys()].map(i=>kappa(new Uint8Array(raw.buffer,i*stride,stride)));
const table=new Uint8Array(Buffer.concat(addresses.map(k=>Buffer.from(k.split(':')[1],'hex'))));

// Use the emitted owner and the actual worker Blob. Only the delivery
// order is controlled. Descriptors occupy the first words of this heap.
async function fixture(capacity,{delay,corrupt,lanes=2}={}){
  const issued=new Map(),receipts=[],paused=Promise.withResolvers();
  const host=Function('Worker',compiled+';return PrismFrame;')(class {
    constructor(url){
      this.peer=resolveObjectURL(url).text().then(code=>{
        const peer={postMessage:data=>queueMicrotask(()=>this.onmessage({data}))};
        Function('self',code)(peer);
        return peer;
      });
    }
    async postMessage(job){
      const data=structuredClone(job);
      if(data.signal){
        const index=addresses.indexOf(data.key);
        assert(index>=0&&!issued.has(index));
        issued.set(index,data);
        if(delay===index)await paused.promise;
        if(corrupt===index)data.source=new Blob([new Uint8Array(stride)]);
      }
      await (await this.peer).onmessage({data});
    }
    terminate(){}
  });
  await host.payloadReady;
  const heap=new Uint8Array(new SharedArrayBuffer(raw.byteLength+capacity));
  const words=new Uint32Array(heap.buffer,0,Math.floor(heap.byteLength/stride));
  const {pool}=host.cellStore();
  let cursor=raw.byteLength;
  pool.bind(bytes=>{cursor+=bytes;return cursor-bytes;},()=>{},()=>heap);
  pool.resize(capacity);
  const gather=host.tensorGather(async name=>({lanes,spare:0,source,start:0,length:source.size,
    retention:2,capacity:2*stride,authority:0,table:table.slice(),seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',source.size)}),
    row=>receipts.push(row),pool);
  const use=(i,route=[1,1,1,1])=>gather('test',0,[i*stride,(i+1)*stride],stride,'expert',()=>heap,i*stride,route);
  const finish=()=>{
    pool.unlock();
    const s=pool.stats();
    assert.equal(s.operandPins,s.operandDrains);
    assert.equal(s.operandReservedBytes,s.operandCommittedBytes+s.operandAbandonedBytes);
    assert(s.poolPeakBytes<=capacity);
    assert.equal(s.directIssuedBytes,s.directAcceptedBytes+s.directRevokedBytes);
    return s;
  };
  return {words,use,finish,receipts,issued,resume:()=>paused.resolve()};
}

test('the placement frontier follows credit while publication waits for the last proof',async()=>{
  const full=raw.byteLength+receiptBytes;
  for(const credit of [full,full-1]){
    const f=await fixture(credit,{delay:2});
    await f.use(0);
    assert.deepEqual([...f.issued.keys()],[0,2]);
    assert.equal(f.issued.get(0).target.byteOffset,f.words[0]);
    const next=f.use(2);
    try{
      await new Promise(setImmediate);
      assert.equal(f.receipts.length,1);
      assert.equal(f.words[2],0);
      assert.equal(f.words[3],0);
      assert.equal(f.words.slice(raw.length).includes(raw[3]),credit===full);
    }finally{f.resume();}
    await next;
    assert.deepEqual([...f.words.slice(0,raw.length)].map(ptr=>f.words[ptr/stride]),[...raw]);
    assert.equal(f.words[2],f.issued.get(2).target.byteOffset);
    const s=f.finish();
    assert.equal(s.currentJobs,1);
    assert.equal(s.concurrentProofJobs,1);
    assert.equal(s.mixedDescriptors,1);
    assert.equal(s.capacityJoins,Number(credit<full));
    assert.equal(s.proofJobs,raw.length);
    assert.equal(s.operandReservedBytes,raw.byteLength);
  }
});

test('a failed current or advanced writer cannot publish the other proof in its group',async()=>{
  for(const corrupt of [0,2]){
    const f=await fixture(raw.byteLength+receiptBytes,{corrupt});
    if(corrupt)await f.use(0);
    await assert.rejects(f.use(corrupt),/Unpublished proof/);
    assert.equal(f.receipts.length,Number(!!corrupt));
    assert.deepEqual([...f.words.slice(corrupt,corrupt+2)],[0,0]);
    const s=f.finish();
    assert.equal(s.operandAbandonedBytes,2*stride);
    assert.equal(s.directRevokedBytes,stride);
  }
});

test('changed demand drains the original writer without borrowing its proof',async()=>{
  const f=await fixture(raw.byteLength+receiptBytes,{delay:2});
  await f.use(0);
  const next=f.use(0,[1,1,0,0]);
  try{
    await new Promise(setImmediate);
    assert.equal(Atomics.load(f.issued.get(2).signal,0),state.revoked);
    assert.equal(f.receipts.length,1);
  }finally{f.resume();}
  await next;
  assert.equal(f.finish().directRevokedBytes,stride);
});

test('no available peer or receipt credit leaves exactly the original proof obligations',async()=>{
  for(const [lanes,capacity] of [[1,raw.byteLength+receiptBytes],[2,raw.byteLength]]){
    const f=await fixture(capacity,{lanes});
    await f.use(0);
    await f.use(2);
    assert.equal(f.issued.size,0);
    assert.deepEqual([...f.words.slice(0,raw.length)].map(ptr=>f.words[ptr/stride]),[...raw]);
    assert.equal(f.finish().proofJobs,raw.length);
  }
});

test('only unresolved proofs may borrow current credits, in either completion order',async()=>{
  for(const reverse of [true,false]){
    const calls=[],accepted=[],reserved=[],reads=[];
    const spans=new Map([['advance',{}],['read',{}],['retained',{proof:{}}],['new',{}],['owner',{}]]);
    const team={stats:{mixedDescriptors:0,directAcceptedBytes:0,directJoinMicros:0},prepare(key){
      calls.push(key);
      const target=Uint8Array.of(1);
      const gate=Promise.withResolvers();
      return {grant:{target},ready:()=>gate.resolve({verified:key,bytes:target}),accept:()=>gate.promise};
    }};
    const issued=new Map([['advance',{key:'advance',inflight:team.prepare('advance'),stride:1,team}],
      ['read',{promise:Promise.resolve()}]]);
    const schedule=frontierPlan(issued,{fits:()=>true,resolveWrite:(key,ok)=>accepted.push([key,ok])},
      keys=>reserved.push(...keys),blob=>reads.push(blob));
    // One read already issued, one proof already held, one peer takes
    // the new address. The read and final address still need a proof.
    const prepare=team.prepare;
    team.prepare=key=>calls.length<2?prepare(key):undefined;
    assert.equal(await schedule.bind(spans,1,team),2);
    assert.deepEqual(calls,['advance','new']);
    assert.deepEqual(reads,[]);
    assert.deepEqual(reserved,['read','retained','new','owner']);
    const order=reverse?calls.toReversed():calls;
    const joins=new Map(order.map(key=>[key,schedule.accept(issued.get(key))]));
    for(const [i,key] of order.entries()){
      issued.get(key).inflight.ready();
      assert.equal((await joins.get(key)).verified,key);
      assert.deepEqual(accepted,order.slice(0,i+1).map(k=>[k,true]));
    }
    assert.equal(team.stats.directAcceptedBytes,2);
  }
});

test('capacity-constrained placement starts unclaimed reads before draining controls',async()=>{
  const gate=Promise.withResolvers(),events=[];
  const team={stats:{mixedDescriptors:0,capacityJoins:0,directAcceptedBytes:0,directJoinMicros:0}};
  const target=Uint8Array.of(1);
  const issued=new Map([['a',{key:'a',stride:1,team,inflight:{grant:{target},accept:()=>gate.promise}}],
    ['b',{promise:Promise.resolve()}]]);
  const schedule=frontierPlan(issued,{fits:()=>false,resolveWrite:key=>events.push(key)},
    keys=>events.push([...keys]),blob=>{events.push(blob);return Promise.resolve({buffer:new ArrayBuffer(1)});});
  const spans=new Map([['a',{}],['b',{}],['c',{blob:'read c'}]]);
  const bound=schedule.bind(spans,1,team);
  assert.deepEqual(events,['read c']);
  gate.resolve({verified:'a',bytes:target});
  assert.equal(await bound,2);
  assert.deepEqual(events,['read c','a',['a','b','c']]);
  assert.equal(team.stats.capacityJoins,1);
});

test('an issued writer cannot satisfy another address or an equal copy',async()=>{
  const target=Uint8Array.of(1);
  for(const result of [{verified:'a',bytes:target.slice()},{verified:'b',bytes:target}]){
    const item={key:'a',stride:1,inflight:{grant:{target},accept:async()=>result}};
    const schedule=frontierPlan(new Map([['a',item]]),{resolveWrite:()=>assert.fail()},()=>assert.fail());
    assert.equal(await schedule.bind(new Map([['a',{}]]),1,{}),0);
    await assert.rejects(schedule.accept(item),/Invalid physical receipt/);
  }
});
