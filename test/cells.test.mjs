import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cellStore} from '../src/prism/cells.mjs';
import {quote,retirements,residency} from '../src/prism/residency.mjs';

function fixture(capacity,unit,storage=capacity*2) {
  const heap=new Uint8Array(new SharedArrayBuffer(capacity+1));
  const data=new Uint8Array(storage),slots=[],records=[];
  for(let i=1;i+unit<=heap.length;i+=unit) slots.push(i);
  let closed=false;
  const s=cellStore(sample=>records.push(sample),async()=>({
    read(view,at){view.set(data.subarray(at,at+view.length));return view.length;},
    write(view,at){data.set(view,at);return view.length;},
    reset(){data.fill(0);},close(){closed=true;}
  }),async()=>({quota:storage,usage:0}));
  s.bind(n=>{assert.equal(n,unit);return slots.pop();},ptr=>slots.push(ptr),()=>heap);
  s.plan(capacity+unit,unit,0,1);
  const view=(...args)=>{const p=s.borrow(...args);return heap.subarray(p,p+unit);};
  return {s,records,data,closed:()=>closed,view};
}
test('identical live extents share one allocation until a writer diverges',async()=>{
  const {s,view,closed,records}=fixture(24,8);
  for(const i of [0,1]) s.register(i,['K','index'][i],8,4);
  await s.reserve(6);
  view(0,0,true).fill(7);
  const first=view(0,0,false).byteOffset;
  view(1,0,true).fill(7);
  assert.equal(view(1,0,false).byteOffset,first);
  assert.equal(s.stats().kvResidentBytes,8);
  view(1,0,true)[0]=9;
  assert.equal(view(0,0,false)[0],7);
  assert.equal(view(1,0,false)[0],9);
  view(0,1,true).fill(3);
  assert.equal(view(0,0,false).byteOffset,first);
  assert.equal(s.stats().kvWriteBytes,0);
  s.release(0,true);
  s.release(1,true);
  s.settle();
  assert.ok(closed());
  assert.equal(records.at(-1).kvClaimBytes,records.at(-1).kvReleaseBytes);
});
test('the same graph retains multiple extents, spills under pressure and reuses released capacity',async()=>{
  const {s,view}=fixture(24,8);
  s.register(1,'V',8,4);
  await s.reserve(6);
  for(let i=0;i<3;i++) view(1,i,true).fill(1+i);
  assert.equal(s.stats().kvResidentBytes,24);
  assert.equal(s.stats().kvWriteBytes,0);
  s.plan(24,12,4,2);
  assert.equal(s.stats().kvResidentBytes,8);
  assert.equal(s.stats().kvWriteBytes,16);
  assert.throws(()=>s.plan(16,12,5,3));
  assert.equal(s.stats().graphBatch,2);
  s.plan(32,8,0,1);
  for (let i=0;i<3;i++) assert.ok(view(1,i,false).every(v=>v===i+1));
  assert.equal(s.stats().kvReadBytes,16);
  assert.equal(s.stats().kvResidentBytes,24);
});
test('a concurrent value cannot evict the key read by the same heads',async()=>{
  const {s,view}=fixture(8,8);
  s.register(1,'K',8,4);
  s.register(2,'V',8,4);
  await s.reserve(2);
  const key=view(1,0,true);
  key.fill(9);
  assert.throws(()=>view(2,0,false,true),/active dependencies/);
  assert.ok(key.every(v=>v===9));
  assert.throws(()=>s.settle(),/active dependencies/);
});
test('corrupt backing fails before a score can settle',async()=>{
  const {s,view,data,records}=fixture(8,8);
  s.register(1,'index',8,4);
  await s.reserve(4);
  view(1,0,true).fill(1);
  view(1,1,true).fill(2);
  data[0]^=1;
  assert.throws(()=>view(1,0,false),/Unverified/);
  assert.throws(()=>s.settle(),/Unverified/);
  assert.equal(records.length,0);
});
test('changing one extent repeatedly reuses freed storage',async()=>{
  const {s,view}=fixture(8,8);
  s.register(1,'V',8,4);
  await s.reserve(4);
  for(let i=0;i<256;i++){
    const row=view(1,i%2,true);
    if (i>=2) assert.ok(row.every(v=>v===i-2));
    row.fill(i);
    assert.ok(s.stats().kvFileBytes<=16);
  }
});
test('cost resolution matches exhaustive admissible sets with mixed widths and pins',()=>{
  const candidates=[{bytes:8,write:9},{bytes:5,write:4},{bytes:4,write:3},
    {bytes:4,write:2},{bytes:17,write:0,pinned:true}];
  for(let need=0;need<=21;need++){
    let best=Infinity;
    for(let mask=0;mask<2**candidates.length;mask++){
      const set=candidates.filter((_,i)=>mask&(1<<i));
      if(set.some(p=>p.pinned)||set.reduce((a,p)=>a+p.bytes,0)<need)continue;
      best=Math.min(best,set.reduce((a,p)=>a+p.write,0));
    }
    const plan=retirements(candidates,need);
    assert.equal(plan.reduce((a,p)=>a+p.write,0),best);
    assert.ok(!plan.some(p=>p.pinned));
  }
  const pool=residency(16), victims=[];
  const weight=pool.claim(8,()=>({restore:2,write:0}),()=>victims.push('weight'));
  const index=pool.claim(8,()=>({restore:2,write:0}),()=>victims.push('index'));
  pool.unlock();
  pool.demand(weight,2);
  pool.demand(index,9);
  pool.claim(8,()=>({restore:1,write:0}),()=>{});
  assert.deepEqual(victims,['index']);
  pool.schedule();
  assert.equal(quote(weight).distance,Infinity);
});
test('the final address in the declared domain resolves without reserving the whole backing file',async()=>{
  const {browser:{context:c}}=JSON.parse(readFileSync('prism/lifetime.json'));
  const stride=c.projectedFullKvMiB*2**20/c.logicalCells;
  const unit=c.initialCells*stride;
  const {s,view}=fixture(unit,unit);
  const logical=c.logicalCells*stride;
  assert.ok(logical>c.linearMemoryMaxBytes);
  s.register(1,'aggregate-layout-test',unit,stride);
  await s.reserve(c.logicalCells);
  const last=Math.ceil(logical/unit)-1;
  view(1,0,true)[0]=13;
  view(1,last,true)[unit-1]=61;
  assert.equal(view(1,0,false)[0],13);
  assert.equal(view(1,last,false)[unit-1],61);
  assert.equal(s.stats().kvResidentBytes,unit);
  assert.equal(s.stats().kvStoredBytes,unit*2);
  assert.equal(s.stats().kvReservedBytes,logical);
});
test('short writes fail the operation and cannot settle a stale extent',async()=>{
  const s=cellStore(()=>assert.fail(),async()=>({write:()=>0}),async()=>({quota:8,usage:0}));
  const heap=new Uint8Array(5);
  s.bind(()=>1,()=>{},()=>heap);
  s.plan(8,4,0,1);
  s.register(1,'K',4,1);
  await s.reserve(8);
  s.borrow(1,0,true);
  assert.throws(()=>s.borrow(1,1,true),/Short KV/);
  assert.throws(()=>s.settle(),/Short KV/);
});

test('a missing measurement remains unknown and a clean dead extent has no transport debt',()=>{
  const live={bytes:2,write:null,restore:null,next:1};
  assert.deepEqual(quote(live),{unknown:2,micros:0,distance:1});
  const cold={...live,bytes:2**20};
  assert.deepEqual(quote(cold),quote(live));
  const dead={...cold,write:0,next:undefined};
  assert.deepEqual(quote(dead),{unknown:0,micros:0,distance:Infinity});
  const known={...cold,write:10,restore:33};
  assert.deepEqual(retirements([cold,known],cold.bytes),[known]);
  assert.deepEqual(retirements([known,dead],cold.bytes),[dead]);
});

test('a shared provider preserves the next sparse attention run over an undemanded weight',async()=>{
  const {s,view}=fixture(5*8,8);
  for(const id of [1,2]) s.register(id,id===1?'K':'V',8,4);
  await s.reserve(6);
  for(const id of [1,2]) {
    view(id,1,true).fill(id);
    view(id,0,true).fill(id+2);
  }
  const rows=Int32Array.of(-1,0,1,2,3,0);
  s.forecast(1,2,rows,rows.length,2,0);
  assert.equal(view(1,0,false)[0],3);
  assert.equal(view(2,0,false,true)[0],4);
  let retired=0;
  s.pool.install(new Uint8Array(8),15,()=>++retired);
  s.pool.unlock();
  s.pool.makeRoom(8);
  assert.equal(retired,1);
  assert.equal(s.stats().kvWriteBytes,0);
  for (const [cursor,page] of [[3,1],[5,0]]) {
    s.forecast(1,2,rows,rows.length,2,cursor);
    assert.equal(view(1,page,false)[0],page===1?1:3);
    assert.equal(view(2,page,false,true)[0],page===1?2:4);
  }
});

test('attention discloses dense and sparse future demand without storing historical hits',async()=>{
  for (const rows of [null,Int32Array.of(0,1,-1,2)]) {
    const {s,view}=fixture(4*8,8);
    for(const id of [1,2]) s.register(id,id===1?'K':'V',8,4);
    await s.reserve(6);
    // First restore the future pair to establish measured clean offers.
    for(const id of [1,2]) view(id,1,true).fill(id);
    for(const id of [1,2]) view(id,2,true).fill(id+2);
    s.plan(8,8,0,1);
    s.plan(40,8,0,1);
    for (const page of [1,2]) for (const id of [1,2]) view(id,page,false);
    const before=s.stats().kvReadBytes;
    s.forecast(1,2,rows,4,2,0);
    view(1,0,false);
    view(2,0,false,true);
    s.forecast(1,2,rows,4,2,rows?3:2);
    assert.equal(view(1,1,false)[0],1);
    assert.equal(view(2,1,false,true)[0],2);
    assert.equal(s.stats().kvReadBytes,before);
  }
});

test('the placement plan borrows a region once and serves later demands without malloc',()=>{
  const pool=residency(32);
  const data=new Uint8Array(33);
  let allocations=0;
  pool.bind(n=>{assert.equal(n,32);++allocations;return 1;},()=>{},()=>data,()=>allocations?0:32);
  const pending=pool.prepare(4,8);
  const active=pending.map((ptr,i)=>pool.install(new Uint8Array(8).fill(i),1,()=>{},ptr));
  pool.unlock();
  pool.touch(active[0].offer);
  pool.demand(active[1].offer,1);
  const joined=pool.prepare(1,16);
  assert.equal(joined[0],17);
  assert.equal(allocations,1);
  assert.equal(pool.stats().poolRetiredBytes,16);
  assert.equal(pool.stats().poolPressure,0);
  assert.equal(data[active[1].ptr],1);
  pool.vacate(joined[0]);
  assert.equal(pool.stats().poolReservedBytes,32);
  pool.unlock();
  pool.resize(0);
  assert.equal(pool.stats().poolReservedBytes,0);
});

test('a pinned interval cannot be included in a contiguous lease or moved',()=>{
  const pool=residency(24),heap=new Uint8Array(25);
  pool.bind(n=>{assert.equal(n,24);return 1;},()=>{},()=>heap);
  const blocks=pool.prepare(3,8).map((p,i)=>pool.install(new Uint8Array(8).fill(i),1,()=>{},p));
  pool.unlock();
  pool.touch(blocks[1].offer);
  assert.throws(()=>pool.prepare(1,16),/contiguous/);
  assert.equal(pool.stats().poolPressure,0);
  assert.equal(heap[blocks[1].ptr],1);
  assert.equal(pool.stats().poolRetiredBytes,0);
});

test('an allocator refusal invalidates admission without probing or evicting unrelated data',()=>{
  const pool=residency(32);
  let calls=0;
  pool.bind(()=>{calls++;return 0;},()=>assert.fail(),()=>assert.fail(),()=>32);
  assert.throws(()=>pool.acquire(16),/allocation refused/);
  assert.equal(calls,1);
  assert.equal(pool.stats().poolPressure,1);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('host placement reserves overlapping workspaces and counts the live output once',()=>{
  const rows=[];
  const s=cellStore(x=>rows.push(x));
  const heap=new Uint8Array(256);
  let committed=104;
  s.configure({residentBytes:224,arenaBytes:12,verificationBytes:8,transportReservedBytes:20});
  s.bind(n=>{committed+=n;return 104;},()=>{},()=>heap,()=>256-committed,()=>committed);
  s.plan(192,32,8,1,16,8,256);
  const plan=s.stats();
  assert.equal(plan.graphFixedBytes,64);
  assert.equal(plan.graphOutputBytes,8);
  assert.equal(plan.poolCapacityBytes,224-64-32-8-16-12-8-20);
  assert.throws(()=>s.plan(192,32,8,1,16,65,256),/logits/);
  assert.throws(()=>s.plan(192,80,32,1,16,8,256),/storageBytes/);
  s.pool.install(new Uint8Array(32),1,()=>{});
  s.settle();
  assert.equal(rows[0].runtimeBytes,104);
  assert.equal(rows[0].wasmCommittedBytes,136);
  assert.equal(rows[0].wasmTailBytes,120);
  committed-=8;
  s.settle();
  assert.equal(rows[1].runtimePeakBytes,104);
  assert.equal(rows[1].runtimeBytes,96);
});

test('retirement across tensors honors the next dependency before resolving ties by consumer order',()=>{
  const pool=residency(24),heap=new Uint8Array(25),retired=[];
  pool.bind(()=>1,()=>{},()=>heap);
  const blocks=pool.prepare(3,8).map((ptr,i)=>pool.install(new Uint8Array(8),1,()=>retired.push(i),ptr));
  pool.unlock();
  pool.touch(blocks[0].offer);
  pool.unlock();
  pool.demand(blocks[1].offer,1);
  pool.acquire(8);
  assert.deepEqual(retired,[2]);
});

test('new runtime memory competes with the entire pool only beyond previously charged work',()=>{
  const s=cellStore(()=>{}),heap=new Uint8Array(129);
  let allocated=0,other=64;
  s.bind(n=>{allocated+=n;return 1;},()=>{allocated=0;},()=>heap,
    ()=>128-other-allocated,()=>other+allocated);
  s.plan(96,16,8,1,8,4,128);
  s.pool.install(new Uint8Array(48),1,()=>{});
  s.settle();
  assert.equal(s.stats().graphExtraBytes,0);
  assert.equal(s.stats().poolCapacityBytes,64);
  other+=16;
  s.settle();
  assert.equal(s.stats().graphExtraBytes,16);
  assert.equal(s.stats().poolCapacityBytes,48);
  assert.equal(s.stats().poolLiveBytes,48);
  s.settle();
  assert.equal(s.stats().poolCapacityBytes,48);
});

test('an exact-size incumbent cannot trap a different encoding in a single replacement slot',()=>{
  const pool=residency(32),heap=new Uint8Array(33);
  let end=1;
  pool.bind(n=>{const ptr=end;end+=n;return ptr;},()=>{},()=>heap);
  const original=pool.prepare(4,8).map(ptr=>pool.install(new Uint8Array(8),1,()=>{},ptr));
  pool.unlock();
  const views=[];
  for (let i=0;i<4;i++) {
    const p=pool.install(new Uint8Array(7).fill(i+1),1,()=>{},pool.acquire(7));
    views.push(p);
    pool.unlock();
  }
  assert.equal(pool.stats().poolLiveBytes,28);
  for(const [i,v] of views.entries()) assert.equal(heap[v.ptr],i+1);
  for(const v of original) assert.throws(()=>pool.touch(v.offer),/Unknown/);
  assert.equal(pool.stats().poolAllocations,1);
  const combined=pool.acquire(8);
  assert.ok(combined>0);
  assert.equal(pool.stats().poolPressure,0);
});

test('a contiguous match may protect a more recent neighbor without partitioning capacity',()=>{
  const pool=residency(24),heap=new Uint8Array(25),retired=[];
  let end=1;
  pool.bind(n=>{const p=end;end+=n;return p;},()=>{},()=>heap);
  const pair=pool.prepare(2,6).map((p,i)=>pool.install(new Uint8Array(6),1,()=>retired.push(i),p));
  pool.unlock();
  const exact=pool.install(new Uint8Array(12),1,()=>retired.push(2));
  pool.unlock();
  pool.touch(pair[1].offer);
  pool.unlock();
  assert.equal(pool.acquire(12),exact.ptr);
  assert.deepEqual(retired,[2]);
});
