import {residency as current} from '../src/prism/residency.mjs';
import {beforeMapping} from '../tools/browser-control.mjs';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import catalog from '../prism/experts.json' with {type:'json'};
import trace from '../prism/route-sample.json' with {type:'json'};
import evidence from '../prism/browser-resident.json' with {type:'json'};

const dir=mkdtempSync(resolve('.test-extents-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
async function load(name,refine) {
  const tree=join(dir,name);
  cpSync('src/prism',join(tree,'src/prism'),{recursive:true});
  for(const folder of ['prism','node_modules'])symlinkSync(resolve(folder),join(tree,folder));
  beforeMapping(tree);
  execFileSync('patch',['-R','--batch','--fuzz=0','-p1','-i',resolve('tools/rank-views.patch')],{cwd:tree});
  if (!refine) execFileSync('patch',['-R','--batch','--fuzz=0','-i',resolve('tools/browser-extents.patch'),
    'src/prism/placement.mjs'],{cwd:tree});
  return (await import(pathToFileURL(join(tree,'src/prism/residency.mjs')))).residency;
}
const base=await load('control',false),indexed=await load('indexed',true);
const control=evidence.trials.find(t=>t.arm==='indexed');
const leafBytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
const ids=new Map(),widths=[],names=[];
for(const shard of catalog.shards)for(const {stride,leaves,name} of shard.entries){
  const buf=Buffer.from(leaves,'base64');
  for(let at=0;at<buf.length;at+=leafBytes) {
    const id=buf.toString('hex',at,at+leafBytes);
    if(!ids.has(id)) {
      ids.set(id,widths.length);
      widths.push(stride);
      names.push(name);
    }
  }
}

// Replay real expert IDs. Include a competing row allocation per embedding
// reference as a stress case. Embedding aliases, OS I/O and KV are outside
// this differential check. No future token is disclosed to either planner.
function replay(residency) {
  const {costs:c,metrics:m,routed:r}=control;
  const positions=m.promptTokens+m.outputTokens-1;
  const rows=c.row/positions;
  const rowBytes=(c.gatheredBytes-c.firstVisitBytes-c.withinVisitBytes)/c.row;
  const prefix=trace.groups.length-(m.outputTokens-1)*r.tensors;
  const pool=residency(c.poolCapacityBytes),events=[],resident=new Map(),seen=new Set();
  let end=1,prior,consumed=[];
  pool.bind(n=>{const ptr=end;end+=n;return ptr},assert.fail,assert.fail);
  function claim(key,size,ptr) {
    events.push([key,ptr]);
    const p=pool.claim(size,()=>({restore:null,write:0}),()=>{
      events.push([key,-ptr]);
      pool.vacate(ptr);
      resident.delete(key);
    },ptr,true);
    p.restored=seen.has(key);
    resident.set(key,p);
    seen.add(key);
  }
  let serial=0;
  for(const [i,group] of trace.groups.entries()){
    pool.unlock();
    pool.schedule();
    if(!i || (i>=prefix && (i-prefix)%r.tensors===0)){
      for(const ptr of pool.prepare(rows*(i?1:m.promptTokens),rowBytes))claim(--serial,rowBytes,ptr);
      pool.unlock();
    }
    const size=widths[group[0]],name=names[group[0]];
    if(prior!==name) {consumed=[];prior=name;}
    for(const id of consumed)if(resident.has(id))pool.exhaust(resident.get(id));
    consumed.push(...group);
    const next=trace.groups[i+1];
    if(next && names[next[0]]===name) {
      for (const [j,id] of next.entries()) if(resident.has(id))pool.demand(resident.get(id),j+1);
    }
    const missing=[];
    for(const id of group){
      if(resident.has(id))pool.touch(resident.get(id));
      else missing.push(id);
    }
    if(!missing.length)continue;
    const spans=pool.prepare(missing.length,size);
    for(const key of missing)claim(key,size,spans.pop());
  }
  assert.equal(pool.stats().poolPressure,0);
  return events;
}

test('the span tree preserves each placement and retirement across the entire recorded route',()=>{
  assert.equal(trace.weights,catalog.root);
  const expected=replay(base);
  assert.deepEqual(replay(indexed),expected);
  assert.deepEqual(replay(current),expected);
});
test('a retired blocker reopens earlier cold spans without consuming the next warm view',()=>{
  function run(residency) {
    const pool=residency(18),released=[];
    let at=1;
    pool.bind(n=>{const ptr=at;at+=n;return ptr},assert.fail,assert.fail);
    const slots=pool.prepare(4,3);
    const claim=(ptr,n)=>pool.claim(n,()=>({write:0,restore:1}),()=>{
      released.push(ptr);pool.vacate(ptr);
    },ptr,true);
    const views=slots.map(ptr=>claim(ptr,3));
    claim(pool.acquire(6),6);
    pool.unlock();
    pool.touch(views[1]);pool.touch(views[3]);pool.unlock();
    // A cold operand lies on either side of an intervening warm one.
    assert.equal(pool.acquire(6),13);
    pool.release(views[1]);pool.vacate(slots[1]);
    assert.equal(pool.acquire(6),slots[0]);
    return released;
  }
  assert.deepEqual(run(base),[13,1]);
  assert.deepEqual(run(indexed),[13,1]);
  assert.deepEqual(run(current),[13,1]);
});

test('placement changes remain identical through splits, pins, repricing and turnover',()=>{
  function run(residency,seed) {
    // Reproducible stress inputs. Provider decisions use no random numbers.
    const choose=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
    const capacity=257;
    const pool=residency(capacity),live=new Map(),trace=[];
    pool.bind(n=>{assert.equal(n,capacity);return 1;},()=>{},assert.fail);
    pool.vacate(pool.acquire(capacity));
    for(let i=0;i<capacity*4;i++) {
      pool.unlock();
      pool.schedule();
      for(const [ptr,p] of live) {
        switch (choose(13)) {
          case 0:pool.touch(p);break;
          case 1:pool.demand(p,choose(capacity)+1);break;
          case 2:pool.exhaust(p);break;
          case 3:pool.release(p);pool.vacate(ptr);live.delete(ptr);break;
        }
      }
      const bytes=choose(31)+1;
      let ptr;
      try {ptr=pool.acquire(bytes);}
      catch(e) {assert.match(e.message,/Insufficient/);trace.push(0);continue;}
      const restore=choose(capacity);
      const p=pool.claim(bytes,()=>({write:0,restore}),()=>{
        trace.push(-ptr);live.delete(ptr);pool.vacate(ptr);
      },ptr,true);
      p.restored=!!choose(2);
      live.set(ptr,p);
      trace.push(ptr);
    }
    pool.unlock();pool.resize(0);
    assert.equal(pool.stats().poolLiveBytes,0);
    return trace;
  }
  for(const seed of [0,1,2,3]){
    const expected=run(base,seed);
    assert.deepEqual(run(indexed,seed),expected);
    assert.deepEqual(run(current,seed),expected);
  }
});
