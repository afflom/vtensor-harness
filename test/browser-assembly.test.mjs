import test from 'node:test';
import assert from 'node:assert/strict';
import {assembly} from '../prism/obligations/assembly.mjs';
import {assemblyDomain} from '../src/prism/assembly.mjs';
import {resolveExtents} from '../native/activation/domain.mjs';
import {team} from '../tools/extent-team/team.mjs';
import {evidencePool} from '../tools/activation/snapshots.mjs';

const cut=Function('return '+assembly().cut)();
const bytes=async b=>[...new Uint8Array(await b.arrayBuffer())];
const model={shards:[{bytes:8},{bytes:4}]};
const plan={shards:[{header:2,runs:[[5,7],[2,5],[0,1]]},{header:1,runs:[[7,10]]}]};
const jobs=[[0,6,1],[1,0,1],[0,1,4]].map(([shard,start,bytes],coordinate)=>
  ({shard,start,bytes,coordinate,kappa:'proof-'+coordinate}));
const input=Uint8Array.from({length:10},(_,i)=>i);
const make=(domain,offset=0)=>domain.grant(model,new Blob([input.map(i=>i+offset)]),
  new Blob([Uint8Array.of(11,12,13)]),plan);

test('the ordered journal cuts only at dispatched proof obligations',()=>{
  for(let n=1;n<=input.length;n++)for(let spans=0;spans<=input.length**2;spans++){
    const widths=Array.from({length:n},(_,i)=>cut(i+1,n,spans)-cut(i,n,spans));
    assert(Math.max(...widths)-Math.min(...widths)<=1);
    assert.equal(widths.reduce((a,b)=>a+b),spans);
  }
});
test('verified parts span headers, reordered physical runs and partial edges',async()=>{
  const domain=assemblyDomain(cut);
  const blobs=make(domain);
  const {requests,finish}=domain.bind(blobs,jobs);
  assert.deepEqual(await Promise.all(requests.map(r=>bytes(r.source))),[[4],[13],[12,5,6,2]]);
  assert.throws(finish);
  for(const r of requests.toReversed()){
    assert.throws(finish);
    r.prepare();
    assert.throws(r.prepare);
  }
  const result=finish();
  assert.deepEqual(await Promise.all(result.map(bytes)),[[11,12,5,6,2,3,4,0],[13,7,8,9]]);
  const identity=domain.bind(result,jobs);
  assert.equal(identity.finish(),result);
  assert.equal(identity.requests[0].source,result[0]);
  assert.equal(identity.requests[0].start,jobs[0].start);
});
test('distinct selections, incomplete file geometry and overlapping proofs cannot compose',()=>{
  const domain=assemblyDomain(cut);
  const a=make(domain),b=make(domain,1);
  for(const views of [[a[0],b[1]],a.toReversed(),[a[0],new Blob()],make(assemblyDomain(cut))])
    assert.throws(()=>domain.bind(views,jobs));
  for(const patch of [{bytes:0},{start:8},{shard:2},{start:4}]){
    assert.throws(()=>domain.bind(a,[{...jobs[0],...patch},...jobs.slice(1)]));
  }
  for(const patch of [[5,12],[4,4],[1,4]]){
    const corrupt=structuredClone(plan);
    corrupt.shards[0].runs[0]=patch;
    const views=domain.grant(model,new Blob([input]),new Blob(['abc']),corrupt);
    assert.throws(()=>domain.bind(views,jobs));
  }
});
test('a failed presentation cannot publish across an active independent resolution',async()=>{
  const domain=assemblyDomain(cut),views=make(domain);
  const first=domain.bind(views,jobs),second=domain.bind(views,jobs);
  first.requests[0].prepare();
  for(const req of second.requests)req.prepare();
  assert.throws(first.finish);
  assert.deepEqual(await bytes(second.finish()[1]),[13,7,8,9]);
  assert.notEqual(first.requests[0].source,second.requests[0].source);
});

import {build,decide} from '../tools/assembly/verify.mjs';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
let generation;
const compile=()=>generation??=build();

test('the actual verification team joins all issued spans and drains failures without publishing',async()=>{
  const {compiled}=await compile();
  const start=compiled.startup.indexOf('(function team(');
  const end=compiled.startup.indexOf(')(definitions, workers',start);
  assert(start>0&&end>start);
  const text=compiled.startup.slice(start+1,end);
  assert(text.includes('prepare?.();'));
  assert.equal(text.slice(0,text.indexOf('const verify=')),team.toString().split('const verify=')[0]);
  for(const fault of ['none','mismatch','cancel','placement']){
    const controller=new AbortController();
    const domain=assemblyDomain(fault==='placement'?()=>-1:cut);
    const input=make(domain),pending=[];
    let closed=0,created=0,published=0;
    const assembly={bind(...args){
      const event=domain.bind(...args);
      return {...event,finish(){published++;return event.finish();}};
    }};
    const create=()=>{
      created++;
      return {terminate(){closed++;},postMessage(blob){
        const job=jobs[pending.length];
        pending.push({job,blob,reply:this.onmessage});
      }};
    };
    const bind=Function('assembly','return ('+text+')')(assembly);
    const run=bind(jobs,jobs.length,evidencePool,resolveExtents,create)(input,controller.signal);
    assert.equal(pending.length,jobs.length);
    const [last,...rest]=pending;
    for(const {reply,job} of rest.toReversed())reply({data:job});
    assert.equal(published,0);
    if(fault==='cancel')controller.abort();
    last.reply({data:fault==='mismatch'?{...last.job,kappa:'wrong'}:last.job});
    if(fault==='none'){
      const result=await run;
      assert.equal(published,1);
      assert.deepEqual(await bytes(result.mounted[0]),[11,12,5,6,2,3,4,0]);
      assert.deepEqual(result.receipts,jobs.map(({bytes,kappa})=>({bytes,kappa})));
    }else{
      await assert.rejects(run,fault==='cancel'?{name:'AbortError'}:
        fault==='mismatch'?/Fixed extent identity mismatch/:/Invalid assembly dependency/);
      assert.equal(published,0);
    }
    assert.equal(created,closed);
  }
});

const dir='prism/assembly';
const read=key=>JSON.parse(readFileSync(dir+'/'+key+'.json','utf8'));
test('the comparison binds delivered output, physical costs and independently reversed observations',async()=>{
  const {binding}=await compile();
  const rows=name=>Array.from({length:4},(_,i)=>read(name+'-'+i));
  const first=rows('first'),second=rows('reverse');
  assert.equal(second[0].binding,identity(binding));
  assert.deepEqual(decide(first,second,binding),read('decision'));
  for(const patch of [{preflight:0},{joint:1},{text:''},{longest:Infinity},{binding:first[0].binding},{unconfirmed:1}]){
    const changed=structuredClone(second);
    Object.assign(changed[0],patch);
    assert.throws(()=>decide(first,changed,binding));
  }
  const changed=structuredClone(second);
  changed[0].counters.poolPeakBytes=changed[0].counters.poolCapacityBytes+1;
  assert.throws(()=>decide(first,changed,binding));
  assert.throws(()=>decide(first,first,binding));
});
test('the Console commitment and receipt reproduce the published comparison',async()=>{
  const {report}=await import('../tools/assembly/report.mjs');
  assert.equal(await report(dir),readFileSync(dir+'/README.md','utf8'));
});
