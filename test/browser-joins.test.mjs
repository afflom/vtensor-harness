import {joinCosts} from '../src/prism/join-cost.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {frontier} from '../src/prism/route-frontier.mjs';
import {prelude} from '../tools/joins/lower.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const worker=Function(await prelude()+';return PrismFrame;')();
await worker.payloadReady;

test('no route crosses a source grant, an intervening stage or an outstanding suffix',()=>{
  const group={consumers:3,units:3,views:new Map()};
  const a={group,index:0,tensor:'a'},b={group,index:1,tensor:'b',base:30,stride:2};
  const s={capacity:12},t={capacity:12,length:6,start:30};
  const sources=new Map([['a',s]]);
  group.views.set(0,a);
  group.views.set(2,{group,index:2});
  const choose=()=>frontier(s,1,4,[1,0,0],a,sources);
  assert.equal(choose(),undefined);
  group.views.set(1,b);
  assert.equal(choose(),undefined);
  sources.set('b',t);
  assert.deepEqual(frontier(s,1,4,[1,0,1],a,sources),{source:s,begin:2,stride:4,sibling:false});
  assert.deepEqual(choose(),{source:t,begin:0,stride:2,sibling:true});
  t.capacity--;
  assert.throws(choose,/grant/);
  t.capacity++;
  b.group={...group};
  assert.throws(choose,/grant/);
});

function fixture(corrupt=false){
  const names=['first','second'];
  const heap=new Uint8Array(new SharedArrayBuffer(128)),words=new Uint32Array(heap.buffer);
  const {pool}=worker.cellStore();
  const stride=words.BYTES_PER_ELEMENT;
  let leased=false;
  pool.bind(bytes=>{assert.equal(bytes,stride);assert(!leased);leased=true;return heap.length-stride;},
    ()=>{assert(leased);leased=false;},()=>heap);
  pool.resize(stride);
  const receipts=[];
  const read=async name=>{
    const index=names.indexOf(name);
    const values=Uint32Array.of(13+index,27+index,40+index);
    const table=new Uint8Array(Buffer.concat(Array.from(values.keys(),i=>
      Buffer.from(kappa(new Uint8Array(values.buffer,i*stride,stride)).split(':')[1],'hex'))));
    if(corrupt&&index)values[1]++;
    const source=new Blob([values]),length=source.size;
    return {lanes:1,spare:0,source,start:0,length,retention:1,capacity:stride,authority:index,table,
      projection:{family:'unit',consumers:names.length,index},
      seal:viewAddress(kappa(table),name,0,stride,'expert-catalog',length)};
  };
  const gather=worker.tensorGather(read,v=>receipts.push(v),pool);
  const use=(name,i)=>gather(name,0,[i*stride],stride,'expert',()=>heap,(i*names.length+names.indexOf(name))*stride,
    Array.from({length:3},(_,j)=>i===j?2:0));
  const advance=async()=>{
    await use('first',0);
    assert.equal(pool.stats().issuedBytes,0);
    await use('second',0);
    await use('first',1);
    assert.equal(pool.stats().siblingIssuedBytes,stride);
    assert.equal(pool.stats().siblingJoinedBytes,0);
    assert.equal(pool.stats().poolLiveBytes,stride);
    assert.equal(words[words[2]/stride],27);
  };
  return {pool,advance,use,receipts,words,stride};
}
test('the next authorized projection joins through one physical slot without mutating the active reader',async()=>{
  const {pool,advance,use,receipts,words,stride}=fixture();
  await advance();
  await use('second',1);
  assert.equal(words[words[3]/stride],28);
  assert.equal(pool.stats().siblingJoinedBytes,stride);
  assert.equal(pool.stats().siblingWithdrawnBytes,0);
  assert.equal(pool.stats().transportColumns,8);
  assert.equal(receipts.length,4);
  pool.unlock();
  assert.equal(pool.stats().operandPins,pool.stats().operandDrains);
});
test('a changed coordinate drains the old preparation before satisfying the next demand',async()=>{
  const {pool,advance,use,words,stride}=fixture();
  await advance();
  await use('second',2);
  assert.equal(words[words[5]/stride],41);
  assert.equal(pool.stats().siblingJoinedBytes,0);
  assert.equal(pool.stats().siblingWithdrawnBytes,stride);
});
test('a corrupt sibling fails closed without publishing or disturbing the preceding proof',async()=>{
  const {pool,advance,use,receipts,words,stride}=fixture(true);
  await advance();
  await assert.rejects(use('second',1),/identity mismatch/);
  assert.equal(receipts.length,3);
  assert.equal(words[3],0);
  assert.equal(pool.stats().operandAbandonedBytes,stride);
  assert.equal(pool.stats().poolLiveBytes,0);
});


function ledger(){
  let t=0;
  const stats={pricedJoins:0};
  for(const plan of ['read','inline','prove']){
    stats[plan+'Micros']=stats[plan+'Joins']=0;
  }
  const model=joinCosts(stats,()=>t);
  const arg={source:{},stride:16,shape:[3,4],offsets:[48,64],lanes:2,proofs:1};
  const measure=(duration,change={})=>{
    const method=model.choose({...arg,start:t});
    t+=duration;
    const {source,offsets,stride}={...arg,...change};
    model.join(source,offsets,stride);
    return method;
  };
  return {model,arg,stats,measure};
}
test('only matching joins price the next choice and a change in critical latency can reverse it',()=>{
  const {model,arg,stats,measure}=ledger();
  model.choose({...arg,start:0});
  model.abandon();
  assert.equal(measure(1,{source:{}}),'read');
  assert.equal(measure(1,{offsets:[48,80]}),'read');
  assert.equal(measure(1,{stride:8}),'read');
  assert.equal(stats.readJoins,0);
  assert.equal(measure(14),'read');
  assert.equal(measure(19),'inline');
  assert.equal(measure(11),'prove');
  assert.equal(measure(29),'prove');
  assert.equal(measure(30),'read');
  assert.equal(measure(17),'inline');
  assert.equal(stats.proveMicros,40000);
  assert.equal(stats.pricedJoins,3);
});
test('an observed price cannot authorize a proof lane or cross a different shape',()=>{
  const {arg,measure,stats}=ledger();
  for(const field of ['proofs','lanes']){
    const old=arg[field];
    arg[field]=0;
    assert.equal(measure(12),'read');
    assert.equal(measure(9),'inline');
    assert.equal(measure(8),'inline');
    arg[field]=old;
  }
  assert.equal(stats.proveJoins,0);
  arg.shape=[4,3];
  assert.equal(measure(10),'read');
  assert.equal(stats.pricedJoins,2);
});

test('free proof workers cannot exceed the spare execution grant while a reader runs',async()=>{
  const {lowerTransport}=await import('../tools/joins/lower.mjs');
  const {readFileSync}=await import('node:fs');
  const template=new URL('../tools/ready/transport.mjs',import.meta.url);
  const code=lowerTransport(readFileSync(template,'utf8')).replaceAll('../../src/prism/',new URL('../../src/prism/',template).href);
  const {transport}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  for(const spare of [0,1,2,3]){
    const source={start:0,length:4,retention:2,capacity:2,source:new Blob(['abcd']),spare,proofs:new Map()};
    const stage=transport(()=>({prepare:true}),(_,i)=>i);
    let count=0;
    const team={available:()=>2,prepare(key,blob){count++;return blob.arrayBuffer().then(buffer=>({verified:key,buffer}));}};
    for(let i=0;i<3;i++){
      stage.extend(source,[1,1,1,1],[0,1],1,new Map(),team);
      const spans=new Map([[2,{relative:2}],[3,{relative:3}]]);
      assert(stage.match(source,spans));
      for(const [k,span] of spans){
        span.blob=source.source.slice(k,k+1);
        await stage.consume(source,k,span,1);
      }
      stage.extend(source,[1,1,1,1],[2,3],1,new Map(),team);
    }
    assert.equal(count,Math.min(spare,team.available()));
    assert.equal(stage.pending,0);
  }
});

test('release compares whole requests across workloads with no exchange rate for internal savings',async()=>{
  const {decision}=await import('../tools/joins/promote.mjs');
  const block=(elapsedMs,wallMs)=>[
    {candidate:false,elapsedMs:10,wallMs:15,localMicros:4000},
    {candidate:true,elapsedMs,wallMs,localMicros:300}
  ];
  assert.equal(decision({a:block(10,15)}).promote,false);
  assert.equal(decision({a:block(9,16)}).promote,false);
  assert.equal(decision({a:block(7,9),b:block(11,14)}).promote,false);
  assert.equal(decision({a:block(7,9),b:block(10,15)}).promote,true);
  assert.throws(()=>decision({a:block(1,NaN)}));
  assert.throws(()=>decision({a:block(1,1).slice(1)}));
});
