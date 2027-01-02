import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch,relation} from '../tools/transport-credit/lower.mjs';
import {credit} from '../prism/obligations/transport-credit.mjs';
import {plan} from '../tools/critical/lower.mjs';

const source=dispatch().replaceAll('../../src/prism/',new URL('../src/prism/',import.meta.url).href);
const {transport}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
function fixture(keys,retention,idle=retention){
  const stride=Uint32Array.BYTES_PER_ELEMENT;
  const route=keys.map(()=>1);
  const offsets=route.slice(0,retention).map((_,i)=>i*stride);
  const grant={start:0,length:keys.length*stride,capacity:retention*stride,retention,spare:idle,
    source:new Blob([new Uint32Array(keys.length)]),proofs:new Map()};
  const reads=new Map();
  const team={available:()=>idle-reads.size,prepare(key,blob,relative,width){
    assert(!reads.has(key)&&blob===grant.source&&team.available()>0);
    const task=Promise.withResolvers();
    reads.set(key,{...task,relative,width});
    return task.promise;
  }};
  const finish=key=>{
    const {resolve,relative,width}=reads.get(key);
    reads.delete(key);
    resolve({verified:key,buffer:new ArrayBuffer(width),micros:1,relative});
  };
  const t=transport((a,b,known)=>({prepare:a&&b&&!known}),(_,i)=>keys[i]);
  const active=new Map(keys.slice(0,retention).map(k=>[k,{delegated:true}]));
  const resident=new Map();
  const begin=()=>t.recycle(grant,route,offsets,stride,resident,team,active);
  const end=()=>t.extend(grant,route,offsets,stride,resident,team);
  return {t,begin,end,reads,finish,grant,route,stride,resident,active,team};
}

test('the proof axis expires before publication, and no competing read can be omitted',()=>{
  const changed=structuredClone(plan.manifest);
  changed.release[relation.law.service]=[];
  assert.throws(()=>credit(changed,x=>x));
  const alias=structuredClone(plan.manifest);
  alias.steps[relation.law.barrier].args.push({step:relation.law.read});
  assert.throws(()=>credit(alias,x=>x));
});

test('completion returns real byte capacity, never another lease on the same key',async()=>{
  const {t,begin,end,reads,finish,grant,stride,team}=fixture(['a','b','c','d','e','f'],3);
  const release=begin();
  assert.equal(reads.size,0);
  release('c');
  assert.deepEqual([...reads.keys()],['d']);
  assert.throws(()=>release('c'));
  assert.throws(()=>release('unknown'));
  finish('d');
  release('a');
  assert.equal(t.pending,2);
  assert.equal(reads.size,1);
  release('b');
  end();
  assert.equal(t.pending,3);
  assert.equal(t.stats.recycledJobs,2);
  assert.equal(t.stats.livePeakBytes,grant.capacity);
  for(const key of ['f','e'])finish(key);
  for(const [i,key] of ['d','e','f'].entries()){
    const span={relative:(i+3)*stride};
    assert.equal((await t.consume(grant,key,span,stride,team)).length,stride);
    assert.deepEqual(span.verified,{micros:1});
  }
  assert.equal(t.pending,0);
  assert.equal(t.stats.issuedBytes,t.stats.joinedBytes);
});

test('resident, aliased and undisclosed coordinates do not generate new jobs',async()=>{
  const f=fixture(['a','b','c','d','a','e','f','f','later'],4);
  f.resident.set('e',{});
  const release=f.begin();
  for(const key of f.active.keys())release(key);
  f.end();
  assert.deepEqual([...f.reads.keys()],['f']);
  f.finish('f');
  await f.t.withdraw();
  const last=fixture(['a','b'],2);
  assert.equal(last.begin(),undefined);
  last.end();
  assert.equal(last.t.pending,0);
});

test('a busy proof port withholds early service, and withdrawal drains outstanding jobs',async()=>{
  const f=fixture(['a','b','c','d','e','f'],3,1);
  const release=f.begin();
  release('b');release('a');
  assert.deepEqual([...f.reads.keys()],['d']);
  let settled=false;
  const draining=f.t.withdraw().then(()=>{settled=true;});
  await Promise.resolve();
  assert(!settled);
  assert.throws(()=>release('c'));
  f.finish('d');
  await draining;
  assert.equal(f.t.stats.withdrawnBytes,f.stride);
  assert.equal(f.t.stats.joinedBytes,0);
  assert.equal(f.t.pending,0);
});

test('reject a smaller grant and early publication even on a valid projection',async()=>{
  const f=fixture(['a','b','c','d'],2);
  f.grant.capacity--;
  assert.throws(f.begin);
  f.grant.capacity++;
  const release=f.begin();
  release('a');
  assert.throws(f.end);
  f.finish('c');
  await f.t.withdraw();
});

test('unplaced current leaves have priority over future proof work',async()=>{
  const f=fixture(['a','b','c','d','a','e'],3,1);
  f.active.get('b').delegated=false;
  const release=f.begin();
  release('c');
  assert.equal(f.reads.size,0);
  release('b');
  assert.deepEqual([...f.reads.keys()],['d']);
  release('a');
  f.finish('d');
  f.end();
  assert.equal(f.t.pending,2);
  f.finish('e');
  await f.t.withdraw();
  assert.equal(f.t.stats.withdrawnBytes,2*f.stride);
});
