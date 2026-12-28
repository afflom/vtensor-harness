import {test} from 'node:test';
import assert from 'node:assert/strict';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

import {lifetime,displacement,rowPrices} from '../src/prism/lifetime.mjs';
import {executionViews} from '../src/prism/executable.mjs';
import {residency} from '../src/prism/residency.mjs';
import {tensorGather,cellStore} from '../src/prism/gather.mjs';

function provider(capacity,operand){
  const raw=Uint32Array.of(802,901);
  const stride=raw.BYTES_PER_ELEMENT;
  const layout={format:1,width:1,rows:1,workers:1,rankBytes:stride*2,slots:1,prices:[20,21,1]};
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
    format:1,width:1,rows:1,workers:1,rankBytes:8,slots:1,prices:[1,3,2]}})).prepared,0);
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

// Isolate admission from both clock jitter and GGML. The row prices are
// worker milliseconds. The completion witness is never synthesized here.
function auction({workers,restoration,retired,exposed,forecast,next}){
  const victim={bytes:8,next,measure:()=>({restore:restoration}),forecast};
  let bought;
  const pool={
    stats:()=>({poolCapacityBytes:64,poolRetiredBytes:retired}),
    purchase(size,bid){bought=bid(exposed?[victim]:[]);}
  };
  const views=executionViews(pool,assert.fail);
  const source={ptr:8,offer:{restored:retired>0,measure:()=>({restore:restoration})}};
  const view={group:{units:1},index:0};
  const layout={format:1,width:1,rows:8,workers,rankBytes:16,slots:1,prices:[2,2,1]};
  const selected=new Map([[0,{physical:source}]]);
  const heap=new Uint8Array(64);
  function select(){views.bind(view,[1],layout,selected,[0],()=>heap,0,8,0);}
  select();
  views.install(64);
  select();
  return {bought,...views.stats()};
}

test('one measured transfer can outweigh parallel arithmetic without outweighing serial work',()=>{
  const terms={restoration:500,retired:8,exposed:true};
  const serial=auction({...terms,workers:1});
  const parallel=auction({...terms,workers:8});
  assert.equal(serial.bought,true);
  assert.equal(parallel.bought,false);
  assert.equal(parallel.rankRestoredBytes,8);
  assert.equal(parallel.rankRestoredMicros,500);
  assert.equal(serial.rankDisplacedBytes,8);
  assert.equal(parallel.rankDisplacedBytes,0);
  assert.equal(parallel.rankDeclined,1);
  assert.equal(auction({...terms,workers:8,restoration:100}).bought,true);
  assert.equal(auction({...terms,workers:8,exposed:false}).bought,false);
});

test('a current forecast prices the same displaced bytes exactly once',()=>{
  const terms={workers:8,restoration:500,retired:8,exposed:true};
  assert.equal(auction({...terms,forecast:{current:true,p:0.2}}).bought,true);
  assert.equal(auction({...terms,forecast:{current:false,p:0.2}}).bought,false);
  assert.throws(()=>auction({...terms,workers:0}),/team/);
});


const alignment=Uint32Array.BYTES_PER_ELEMENT;
function mixed(bytes) {
  const pool=residency(bytes);
  pool.bind(n=>{assert.equal(n,bytes);return alignment;},assert.fail,assert.fail);
  pool.vacate(pool.acquire(bytes));
  function lease(n){
    const ptr=pool.acquire(n);
    return pool.claim(n,()=>({write:0,restore:1}),()=>pool.vacate(ptr),ptr,true);
  }
  return {pool,lease};
}

test('a signed view in a split byte span keeps both fragments and the pinned source',()=>{
  const {pool,lease}=mixed(16);
  const raw=lease(2);
  const ptr=pool.purchase(8,()=>true,alignment);
  assert.equal(ptr,8);
  assert.equal(raw.block.ptr,4);
  const prefix=pool.acquire(2),suffix=pool.acquire(4);
  assert.deepEqual([prefix,suffix],[6,16]);
  assert.equal(pool.stats().poolReservedBytes,16);
  for(const addr of [ptr,prefix,suffix])pool.vacate(addr);
  pool.unlock();
  assert.equal(pool.acquire(16),4);
});

test('an unaligned exact hole must not receive an atomic witness or displace a pinned operand',()=>{
  const {pool,lease}=mixed(10);
  lease(2);
  assert.equal(pool.purchase(8,assert.fail,alignment),undefined);
  assert.equal(pool.acquire(8),6);
  assert.throws(()=>pool.purchase(8,assert.fail,0),/alignment/);
});

test('aligned admission prices every actual victim, including padding across a join',()=>{
  const {pool,lease}=mixed(12);
  const keep=lease(2),first=lease(8),last=lease(2);
  pool.unlock();
  pool.touch(keep);
  const bid=victims=>{assert.deepEqual(victims,[first,last]);return true;};
  assert.equal(pool.purchase(8,bid,alignment),8);
  assert.equal(pool.stats().poolRetiredBytes,10);
  assert.equal(pool.acquire(2),6);
  assert.equal(keep.block.ptr,4);
});


// Each byte is either pinned, reclaimable, or free. Exhaust all such
// assignments across two witness words, including every phase of the start.
test('aligned offers match the byte-level feasibility relation under every pin and hole pattern',()=>{
  const n=alignment*2;
  for(let code=0;code<3**n;++code) {
    const {pool,lease}=mixed(n);
    const entries=Array.from({length:n},()=>lease(1));
    pool.unlock();
    const pinned=new Set();
    for(let i=0,states=code;i<n;++i,states=Math.floor(states/3)){
      const p=entries[i];
      if(states%3===0){pool.release(p);pool.vacate(p.block.ptr);}
      if(states%3===1){pool.touch(p);pinned.add(p.block.ptr);}
    }
    const feasible=ptr=>Array.from({length:alignment},(_,i)=>ptr+i).every(at=>!pinned.has(at));
    const ptr=pool.purchase(alignment,()=>true,alignment);
    assert.equal(ptr!==undefined,[alignment,alignment*2].some(feasible),'placement '+code);
    if(ptr!==undefined){
      assert.ok([alignment,alignment*2].includes(ptr)&&feasible(ptr));
      pool.vacate(ptr);
    }
    pool.unlock();
    assert.equal(pool.acquire(n),alignment);
  }
});

test('disclosed dependencies override prediction and unpriced restoration cannot justify retirement',()=>{
  const terms={workers:8,restoration:500,retired:8,exposed:true,forecast:{current:true,p:0}};
  assert.equal(auction(terms).bought,true);
  const blocked=auction({...terms,next:1});
  assert.equal(blocked.bought,false);
  assert.equal(blocked.rankOpportunityMicros,terms.restoration);
  const victim={next:1,bytes:8,measure:()=>({restore:null,write:0})};
  assert.equal(displacement([victim],8,0,0),undefined);
  assert.equal(displacement([{...victim,measure:()=>({restore:0,write:null})}],8,0,0),undefined);
  assert.deepEqual(displacement([{...victim,measure:()=>({restore:10,write:20})}],12,5,0.5),
    {bytes:8,micros:40});
});

test('break-even depends on the observed publication and reuse costs, including fractional demand',()=>{
  for(const workers of [1,3,17]){
    const {direct,first,repeat}=rowPrices(13,workers,4,9,2);
    assert.equal(direct,4*1000*Math.ceil(13/workers)/13);
    for(const visits of [0,1,2,2.25,2.75,3,7]){
      const savings=lifetime(direct,direct,visits)-lifetime(first,repeat,visits);
      assert.equal(savings>0,visits>2.5);
    }
  }
  for(const invalid of [NaN,Infinity,-1,null])assert.throws(()=>lifetime(1,1,invalid));
});
