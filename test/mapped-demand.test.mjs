import test from 'node:test';
import {RingArena} from '../src/host/ring-arena.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {lower} from '../tools/demand/lower.mjs';
import {mappings} from '../tools/demand/mappings.mjs';
import {attribute,footprint} from '../tools/demand/report.mjs';
import {fixturePool} from '../tools/fixture-pool.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import input from '../prism/demand/read.json' with {type:'json'};

const source=lower().replaceAll("from './","from '"+pathToFileURL('src/prism/').href);
const {tensorGather}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

test('the closed vRAM operation agrees with the host for every admitted ordinal distance',()=>{
  const {memory}=new RingArena({useWasm:true});
  const host=new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/harness.wasm')),{env:{memory}}).exports;
  const program=new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(input.wasm,'base64'))).exports;
  const {geometry}=JSON.parse(readFileSync('prism/qwen.json'));
  for(const empty of [false,true])for(const fits of [false,true])
    for(let d=0;d<geometry.expert_count;d++){
      assert.equal(program[input.name](empty,fits,0,d),host[input.name](empty,fits,0,d));
    }
});

function fixture(values,capacity=values.length,bad=-1){
  const size=Uint32Array.BYTES_PER_ELEMENT;
  const parts=values.map(n=>new Uint8Array(size).fill(n));
  const blob=new Blob(parts),receipts=[];
  const {pool,heap,view,refs}=fixturePool(capacity*size,values.length);
  let opened=false;
  const gather=tensorGather(async (name,offsets,stride,role)=>{
    const frames=offsets.map(at=>{
      const i=at/size;
      const payload=kappa(i===bad?new Uint8Array(size):parts[i]);
      return {payload,view:viewAddress(payload,name,at,stride,role)};
    });
    const source=opened?undefined:blob;
    opened=true;
    return {source,start:0,length:blob.size,retention:values.length,frames};
  },r=>receipts.push(r),pool);
  return {refs,receipts,async run(indices){
    await gather('operand',0,indices.map(i=>i*size),size,'expert',()=>heap,0,values.map((_,i)=>+indices.includes(i)));
    indices.forEach((i,j)=>assert.deepEqual(view(j,size),parts[i]));
    return receipts.at(-1).materialized;
  }};
}

test('join exactly the requested intervals and preserve independent proof, alias and retirement',async t=>{
  const sizes=[];
  const original=Blob.prototype.arrayBuffer;
  t.mock.method(Blob.prototype,'arrayBuffer',function(){sizes.push(this.size);return original.call(this);});
  const unit=Uint32Array.BYTES_PER_ELEMENT;
  const f=fixture([1,2,3,4,5,6,6]);
  const a=await f.run([0,1,3,4,5,6]);
  assert.equal(a.sourceRuns,2);
  assert.deepEqual(sizes,[2*unit,3*unit]);
  assert.equal(a.verified.length,5);
  assert.equal(f.refs[4],f.refs[5]);
  const b=await f.run([1,2,3]);
  assert.equal(b.sourceRuns,1);
  assert.deepEqual(sizes,[2*unit,3*unit,unit]);
  assert.equal(await f.run([1,2]),undefined);
  const g=fixture([1,2,3,4],2);
  await g.run([0,1]);
  await g.run([2,3]);
  assert.equal((await g.run([0,1])).verified.length,0);
  assert.deepEqual(sizes.slice(-3),[2*unit,2*unit,2*unit]);
});

test('an invalid constituent cannot publish any pointer or confirmation',async()=>{
  for(const bad of [0,1,2]){
    const f=fixture([1,2,3],3,bad);
    await assert.rejects(f.run([0,1,2]),/identity mismatch/);
    assert(f.refs.every(x=>!x));
    assert.equal(f.receipts.length,0);
  }
});

test('bind advice to live mappings and reject gaps, partial calls, wrong offsets and stale evidence',()=>{
  const table={shards:new Map([['a.gguf',{file:0,bytes:64,ends:new Map([[27,0]])}]]),extents:[{from:11}]};
  const load='5 1.0 mmap(NULL, 64, PROT_READ, MAP_SHARED, 3</a.gguf>, 0) = 0x1000\n';
  const read='5 2.0 madvise(0x1008, 19, MADV_WILLNEED <unfinished ...>\n';
  const done='5 2.1 <... madvise resumed>) = 0\n';
  const good=load+read+done;
  assert.deepEqual(mappings(good,8,table),[[0]]);
  for(const bad of [load+read,read+done,good.replace('19','18'),good.replace('1008, 19','1000, 27'),
    good.replace(') = 0\n',') = -1\n'),load+'5 1.1 munmap(0x1008, 8) = 0\n'+read+done])
    assert.throws(()=>mappings(bad,8,table));
});

test('unresolved graph attribution fails closed and a local repeat is not a second consumer',()=>{
  const trial={order:['one'],one:[{owner:0,projections:[{counts:{prefetches:0},volume:{encodedBytes:0,quoteBytes:0}}]}]};
  assert.throws(()=>attribute(trial,[[],[]]),/ambiguous/);
  assert.equal(footprint([[0,0],[1]]).sharedPayloads,0);
  assert.equal(footprint([[0,0],[1,0],[0]]).sharedPayloads,1);
});

test('every subset of a tensor admits its exact connected components',async()=>{
  const values=[1,2,3,4,5,6];
  for(let bits=1;bits<2**values.length;bits++){
    const ordinals=values.map((_,i)=>i).filter(i=>bits&(1<<i));
    const boundaries=ordinals.filter(i=>!ordinals.includes(i-1));
    const materialized=await fixture(values).run(ordinals);
    assert.equal(materialized.sourceRuns,boundaries.length);
    assert.equal(materialized.keys.length,ordinals.length);
  }
});

test('a warmed or incompatible schedule cannot become a new execution witness',async()=>{
  const {schedule}=await import('../tools/demand/stage.mjs');
  assert.throws(()=>schedule('const phases=[];'));
  const {verifyTrial}=await import('../tools/demand/report.mjs');
  const {teams}=JSON.parse(readFileSync('prism/lanes/result.json'));
  assert.throws(()=>verifyTrial({...teams,order:['isolated','isolated']}));
  teams.overlap[0].timings.cache_n++;
  assert.throws(()=>verifyTrial({...teams,order:['isolated','overlap']}));
});

test('evidence must cover both orders and distinguish lower call counts from measured time',async()=>{
  const {admit,decision}=await import('../tools/demand/decision.mjs');
  const samples=JSON.parse(readFileSync('prism/demand/paired.json'));
  const control=JSON.parse(readFileSync('prism/lanes/browser.json')).worker;
  const candidate=JSON.parse(readFileSync('prism/demand/browser.json')).worker;
  assert.equal(decision(samples,control,candidate).relation,'control');
  assert.throws(()=>admit({samples,control,candidate},candidate.workerSha256),/paired performance/);
  assert.doesNotThrow(()=>admit({samples,control,candidate},control.workerSha256));
  assert.throws(()=>decision(samples.slice(0,2),control,candidate));
  const mixed=structuredClone(samples);
  mixed[1].elapsedMs=mixed[0].elapsedMs/2;
  assert.equal(decision(mixed,control,candidate).relation,'incomparable');
  mixed[1].usage.cached++;
  assert.throws(()=>decision(mixed,control,candidate));
});

test('the public evidence requires the exact cover, numerical checks, both orders and failed-row barriers',async()=>{
  const dir='prism/demand';
  const {plan,verify}=await import('../tools/demand/verify.mjs');
  const {check}=await import('../tools/qualify-flows.mjs');
  const {transport}=await import('../.agents/skills/prism-host-performance/scripts/comparison.mjs');
  const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));
  const receipt=read('receipt');
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  const graph=plan(dir);
  graph.steps.at(-1).requires.pop();
  assert.throws(()=>check(graph,receipt));
  const observation=transport(read);
  assert.equal(observation.cover.reads,read('ranges').reads);
  assert(!JSON.stringify(observation).includes('blake3:'));
  assert.throws(()=>transport(name=>name==='paired'?read(name).reverse().slice(1):read(name)));
});
