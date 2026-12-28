import {test} from 'node:test';
import assert from 'node:assert/strict';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

import {tensorGather,cellStore} from '../src/prism/gather.mjs';

function provider(capacity,operand){
  const raw=Uint32Array.of(802,901);
  const stride=raw.BYTES_PER_ELEMENT;
  const layout={format:1,width:1,rows:1,rankBytes:stride*2,slots:1,prices:[20,21,1]};
  const heap=new Uint8Array(new SharedArrayBuffer(capacity+layout.slots*2*stride));
  const words=new Uint32Array(heap.buffer);
  const {pool}=cellStore();
  let end=layout.slots*2*stride,receipt;
  const opened=new Set();
  pool.bind(n=>{const ptr=end;end+=n;assert.ok(end<=heap.length);return ptr},assert.fail,()=>heap);
  pool.resize(capacity);
  const gather=tensorGather(async (name,offsets,size)=>{
    const source=opened.has(name)?undefined:new Blob([raw]);
    opened.add(name);
    return {source,projection:{family:'layer',index:0,consumers:1,operand},
      start:0,length:raw.byteLength,retention:1,frames:offsets.map(offset=>{
        const payload=kappa(new Uint8Array(raw.buffer,offset,size));
        return {payload,view:viewAddress(payload,name,offset,size,'expert')};
      })};
  },r=>{receipt=r;},pool);
  return {pool,async select(key,{write=true,shape=layout}={}){
    const route=Array.from(raw,(_,i)=>Number(i===key));
    await gather('gate',0,[key*stride],stride,'expert',()=>heap,0,route,shape);
    const [encoded,prepared]=words;
    if(encoded)assert.equal(words[encoded/stride],raw[key]);
    if(encoded&&prepared&&write){
      words[prepared/stride+1]=raw[key];
      Atomics.add(words,prepared/stride,layout.rows);
    }
    if(!encoded){
      assert.ok(prepared);
      assert.equal(words[prepared/stride+1],raw[key]);
    }
    assert.ok(pool.stats().poolLiveBytes<=capacity);
    return {encoded,prepared,receipt:{...receipt,rankCosts:pool.stats()}};
  }};
}
test('one ordered writer publishes for a later input and a changed basis cannot borrow it',async()=>{
  const {select,pool}=provider(12);
  const first=await select(0);
  assert.equal(first.prepared,0);
  const second=await select(0);
  assert.ok(second.encoded && second.prepared);
  const third=await select(0);
  assert.equal(third.encoded,0);
  assert.equal(third.prepared,second.prepared);
  assert.equal(third.receipt.rankCosts.rankPublishes,1);
  assert.equal(third.receipt.rankCosts.rankHits,1);
  assert.equal(pool.stats().poolLiveBytes,8);
  await assert.rejects(select(0,{shape:{format:2,width:1,rows:1,rankBytes:8,slots:1,prices:[1,1,1]}}),/geometry/);
});
test('a partial publication cannot replace its verified source',async()=>{
  const {select}=provider(12);
  const a=await select(0);
  await select(0,{write:false});
  const b=await select(0);
  assert.equal(b.encoded,a.encoded);
  assert.equal(b.receipt.rankCosts.rankIncomplete,1);
  assert.equal(b.receipt.rankCosts.rankHits,0);
});
test('capacity and measured cost independently constrain speculation without changing selection',async()=>{
  const {select}=provider(4);
  for(const key of [0,0,1,1,0])assert.equal((await select(key)).prepared,0);
  const other=provider(12);
  for(const key of [0,0,0])assert.equal((await other.select(key,{shape:{
    format:1,width:1,rows:1,rankBytes:8,slots:1,prices:[1,3,2]}})).prepared,0);
});

test('a changed selection can borrow an earlier expert with the same bound coordinates',async()=>{
  const {select,pool}=provider(24,{width:1,rows:1,units:2,format:1});
  await select(0);
  const issued=await select(0);
  assert.ok(issued.prepared);
  const alternate=await select(1);
  assert.ok(alternate.encoded && alternate.prepared);
  assert.notEqual(alternate.prepared,issued.prepared);
  const returning=await select(0);
  assert.equal(returning.encoded,0);
  assert.equal(returning.prepared,issued.prepared);
  assert.equal(pool.stats().rankHits,1);
  assert.equal(pool.stats().rankPublishes,2);
});

test('the provider refuses an incompatible GGUF binding before publishing a row',async()=>{
  const geometry={width:1,rows:1,units:2,format:1};
  for(const key of Object.keys(geometry)){
    const {select,pool}=provider(12,{...geometry,[key]:geometry[key]+1});
    await assert.rejects(select(0),/Unbound contraction geometry/);
    assert.equal(pool.stats().rankClaimBytes,0);
  }
});
