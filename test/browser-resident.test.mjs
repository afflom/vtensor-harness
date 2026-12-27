import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {control} from '../tools/browser-control.mjs';
import {mkdtempSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {viewAddress} from '../src/prism/transport.mjs';

const dir=mkdtempSync(resolve('.test-resident-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
control(dir);
symlinkSync(resolve('prism'),join(dir,'prism'));
symlinkSync(resolve('node_modules'),join(dir,'node_modules'));
execFileSync('patch',['--batch','--fuzz=0','-d',dir,'-p1','-i',resolve('tools/browser-resident.patch')]);
const {tensorGather,cellStore}=await import(pathToFileURL(join(dir,'src/prism/gather.mjs')));

function fixture() {
  const stride=Uint32Array.BYTES_PER_ELEMENT;
  const data=Uint32Array.from([10,11,12,13,14,15]);
  const capacity=2*stride;
  const heap=new Uint8Array(stride+capacity);
  const words=new Uint32Array(heap.buffer);
  const {pool}=cellStore();
  let end=stride;
  pool.bind(n=>{const ptr=end;end+=n;assert.ok(end<=heap.length);return ptr},assert.fail,()=>heap);
  pool.resize(capacity);
  const receipts=[];
  let opened=false;
  const gather=tensorGather(async(name,offsets,size,role)=>{
    const source=opened?undefined:new Blob([data]);
    opened=true;
    return {source,start:0,length:data.byteLength,retention:1,frames:offsets.map(offset=>{
      const payload=kappa(new Uint8Array(data.buffer,offset,size));
      return {payload,view:viewAddress(payload,name,offset,size,role)};
    })};
  },receipt=>receipts.push(receipt),pool);
  return async (i,other)=>{
    const route=Array.from(data,(_,k)=>Number(i===k||other===k));
    await gather('gate',0,[i*stride],stride,'expert',()=>heap,0,route);
    assert.equal(words[words[0]/stride],data[i]);
    assert.ok(pool.stats().poolReservedBytes<=capacity);
    const {materialized,installedBytes}=receipts.at(-1);
    return installedBytes===0?'resident':materialized.verified.length?'initial':'restore';
  };
}

test('an independently restored leaf keeps its proof and return evidence across route changes',async()=>{
  const run=fixture();
  for(const i of [0,1,2])assert.equal(await run(i),'initial');
  assert.equal(await run(0),'restore');
  assert.equal(await run(3),'initial');
  assert.equal(await run(4),'initial');
  assert.equal(await run(0),'resident');
});

test('actual demand outranks recurrence, and recycled physical addresses lose their preference',async()=>{
  const run=fixture();
  await run(0);
  await run(0);
  await run(2);
  await run(1,2);
  assert.equal(await run(2),'resident');
  assert.equal(await run(0),'restore');
  await run(3);
  await run(4);
  await run(5);
  await run(1);
  assert.equal(await run(0),'restore');
});
test('all release orders coalesce and re-split a provider region without moving a borrower',()=>{
  const widths=[3,5,7,11];
  const bytes=widths.reduce((a,b)=>a+b);
  function* orders(items) {
    if (!items.length) yield [];
    for (const i of items) for (const rest of orders(items.filter(j=>j!==i))) yield [i,...rest];
  }
  for (const order of orders([...widths.keys()])) {
    const {pool}=cellStore();
    let freed=false;
    pool.bind(n=>{assert.equal(n,bytes);return 1},ptr=>{assert.equal(ptr,1);freed=true},assert.fail);
    pool.resize(bytes);
    pool.vacate(pool.acquire(bytes));
    const slots=widths.map(width=>pool.acquire(width));
    assert.deepEqual(slots,[1,4,9,16]);
    for (const i of order) pool.vacate(slots[i]);
    assert.equal(pool.acquire(bytes),1);
    pool.vacate(1);
    assert.equal(pool.stats().poolAllocations,1);
    pool.resize(0);
    assert.equal(freed,true);
    assert.equal(pool.stats().poolReservedBytes,0);
  }
});

test('a cheaper undisclosed release cannot cross a locked or scheduled neighbor',()=>{
  const {pool}=cellStore();
  const heap=new Uint8Array(33);
  pool.bind(n=>{assert.equal(n,32);return 1},assert.fail,()=>heap);
  pool.resize(32);
  const retired=[];
  const parts=pool.prepare(4,8).map((ptr,i)=>
    pool.install(new Uint8Array(8).fill(i),1,()=>retired.push(i),ptr));
  pool.unlock();
  pool.touch(parts[1].offer);
  pool.demand(parts[0].offer,1);
  assert.equal(pool.acquire(16),parts[2].ptr);
  assert.deepEqual(retired,[2,3]);
  pool.vacate(parts[2].ptr);
  assert.equal(pool.acquire(7),parts[2].ptr);
  assert.equal(pool.acquire(9),parts[2].ptr+7);
  assert.equal(heap[parts[1].ptr],1);
});
test('mixed region sizes preserve global order while excluding impossible candidates',()=>{
  const {pool}=cellStore();
  const sizes=[3,13,8,3];
  const capacity=sizes.reduce((sum,n)=>sum+n);
  let at=1;
  pool.bind(n=>{const p=at;at+=n;return p},()=>{},assert.fail);
  pool.resize(capacity);
  const visited=[],retired=[];
  for(const [i,n] of sizes.entries()){
    const ptr=pool.acquire(n);
    pool.claim(n,()=>{visited.push(i);return {write:0,restore:1}},()=>{
      retired.push(i);
      pool.vacate(ptr);
    },ptr,true);
    pool.unlock();
  }
  // The exact eight-byte interval is newer than the older feasible one.
  // Neither of the smaller independent regions can fit, even when free.
  const ptr=pool.acquire(8);
  assert.deepEqual(retired,[1]);
  assert.deepEqual(visited,[1]);
  assert.equal(ptr,1+sizes[0]);
  pool.vacate(ptr);
  pool.resize(0);
});

test('the residency comparison binds both fresh processes, ordered answers and the numerical reference',async()=>{
  const {verify}=await import('../tools/compare-browser-resident.mjs');
  const {request}=await import('../tools/browser-resident-contract.mjs');
  const read=name=>JSON.parse(readFileSync('prism/'+name+'.json'));
  const record=read('browser-resident');
  const {checkpoint,verification}=read('browser-resident-flow');
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,request.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>
    ({id,payloadKappa,requires})),request.steps);
  assert.equal(record.applications.control,read('browser-transit').workers.serial.application);
  assert.notEqual(record.applications.control,record.applications.indexed);
  verify(record);
  for(const t of record.trials.filter(t=>t.arm==='indexed')) {
    const baseline=record.trials.find(b=>b.index===t.index && b.arm==='control');
    const a=t.costs,b=baseline.costs;
    assert.equal(a.firstReadBytes,b.firstReadBytes);
    assert.ok(a.withinReadBytes<b.withinReadBytes);
    assert.ok(a.poolPlanMicros<b.poolPlanMicros);
    assert.equal(a.withinResidentBytes-b.withinResidentBytes,b.withinReadBytes-a.withinReadBytes);
  }
});
