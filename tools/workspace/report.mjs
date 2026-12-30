// Compare placements at equal provider capacity. These are admission replays.
// Only the separate paired run establishes actual concurrent execution.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {quote} from '../../src/host/capacity.mjs';
import {placement,admission} from './admission.mjs';
import {check} from '../qualify-flows.mjs';

const positive=n=>Number.isSafeInteger(n)&&n>0;
const duration=n=>Number.isFinite(n)&&n>0;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function evidence(dir='prism/workspace-trial',observations=dir){
  return {fixture:read(dir,'fixture'),verified:read(dir,'verified'),comparison:read(observations,'comparison'),
    pair:read(observations,'pair'),patch:readFileSync(join(dir,'candidate.diff'),'utf8')};
}

function numerical(row,expected){
  const {input,scores,graphs,timings}=row;
  assert.equal(input,expected.input);
  assert.deepEqual(scores,expected.scores);
  assert.equal(timings.cache_n,0);
  assert.equal(timings.prompt_n,expected.positions);
  assert.equal(timings.predicted_n,scores.length);
  assert(graphs.length&&graphs.every(g=>g.work&&Object.values(g.work).some(positive)));
}

export function evaluate({fixture,verified,comparison,pair}){
  const {expected}=fixture;
  assert.equal(expected.length,2);
  assert(positive(fixture.context)&&positive(verified.bytes));
  for(const key of [verified.runtime,verified.modelKappa,verified.weights,...expected.map(e=>e.input)])
    assert.match(key,/^blake3:[a-f0-9]{64}$/);
  assert.equal(new Set(expected.map(e=>e.input)).size,expected.length);
  for(const e of expected)assert(positive(e.positions)&&e.scores.length);
  for(const row of [verified,comparison,pair]){
    assert.equal(row.modelKappa,fixture.modelKappa);
    assert.equal(row.weights,fixture.weights);
    assert.equal(row.runtime,verified.runtime);
  }
  const runs=comparison.results;
  const arms=['control','candidate'];
  assert.deepEqual(runs.map(r=>r.arm),[...arms,...arms.toReversed()]);
  const hosts=runs.map(r=>{
    numerical(r,expected[0]);
    assert(duration(r.elapsedMs)&&count(r.io.readBytes));
    assert(positive(r.admitted.physical)&&positive(r.workers));
    assert.equal(r.plans.length,1);
    placement(r.initial,r.plans[0]);
    return {bytes:r.admitted.physical,threads:r.workers};
  });
  const modules=new Set();
  const report={};
  for(const arm of arms){
    const rows=runs.filter(r=>r.arm===arm);
    const mean=fn=>rows.reduce((sum,r)=>sum+fn(r),0)/rows.length;
    const module=rows[0].module;
    assert.match(module,/^[a-f0-9]{64}$/);
    assert(rows.every(r=>r.module===module)&&!modules.has(module));
    modules.add(module);
    const peers=hosts.map(h=>rows.map(r=>!!quote(h,()=>r.initial,new Set())));
    report[arm]={meanMs:mean(r=>r.elapsedMs),meanReadBytes:mean(r=>r.io.readBytes),
      meanMappedBytes:mean(r=>r.initial.mapped),graphs:rows.map(r=>r.graphs.length),peers};
  }
  // Do not average away a loss on one host with gains on another.
  const admitted=(arm,i)=>report[arm].peers[i].filter(Boolean).length;
  const lost=hosts.flatMap((_,i)=>admitted('control',i)>admitted('candidate',i)?[i]:[]);

  assert.equal(pair.context,fixture.context);
  assert.equal(pair.width,expected[0].positions);
  assert.equal(pair.results.length,expected.length);
  assert.equal(pair.plans.length,1+expected.length);
  const [probe,primary,secondary]=pair.plans;
  assert(duration(pair.inquiryMs)&&duration(pair.elapsedMs)&&positive(pair.host.bytes)&&positive(pair.host.threads));
  assert(probe.graph<=probe.capacity);
  assert.equal(probe.graph,pair.grant);
  assert.equal(primary.graph,pair.grant);
  assert.equal(primary.capacity,pair.grant);
  assert.deepEqual(admission(pair.host,pair.initial,primary).peer,pair.peer);
  assert(secondary.capacity<=pair.peer.graph);
  assert(pair.snapshots.some(s=>s.length===expected.length&&s.every(positive)));
  for(const s of pair.snapshots)assert(s.every(count)&&s.reduce((sum,n)=>sum+n,0)<=pair.host.threads);
  for(const [i,r] of pair.results.entries()){
    numerical(r,expected[i]);
    placement(r.memory,pair.plans[i+1]);
    assert(duration(r.deliveredMs)&&r.deliveredMs<=pair.elapsedMs);
    assert(count(r.activity.readBytes)&&positive(r.activity.userTicks+r.activity.systemTicks));
  }
  return {...report,lost,paired:{grant:pair.grant,inquiryMs:pair.inquiryMs,elapsedMs:pair.elapsedMs,
    deliveries:pair.results.map(r=>({positions:r.timings.prompt_n,ms:r.deliveredMs,
      graphs:r.graphs.length,readBytes:r.activity.readBytes}))}};
}

export function plan(data){
  const {fixture,verified,comparison,pair,patch}=data;
  const report=evaluate(data);
  const steps=[];
  function bind(id,payload,...requires){
    steps.push({id,requires,payloadKappa:identity(payload)});
    return id;
  }
  const base=bind('verified-operands',{fixture,verified});
  const delta=bind('workspace-change',patch,base);
  const measurements=comparison.results.map((r,i)=>bind('sample-'+i,r,r.arm==='control'?base:delta));
  const replay=bind('admission-replay',report.lost,...measurements);
  const probe=bind('allocator-inquiry',{width:pair.width,grant:pair.grant,plan:pair.plans[0]},base);
  const reservation=bind('peer-admission',{host:pair.host,initial:pair.initial,peer:pair.peer},probe);
  const deliveries=pair.results.map((r,i)=>bind('delivery-'+i,r,reservation));
  const completed=bind('concurrent-completion',pair,...deliveries);
  bind('workspace-review',{report,comparison:identity(comparison)},replay,completed);
  return {action:'create',initialCredits:fixture.initialCredits,steps};
}

export function replay(){
  const base='prism/workspace-trial';
  return [base,join(base,'repeat')].map(dir=>{
    const data=evidence(base,dir);
    check(plan(data),read(dir,'receipt'));
    return evaluate(data);
  });
}

if(import.meta.main){
  const dir=process.argv[2];
  if(dir){
    // A fresh comparison fails on lost admission. Replaying a historical
    // refusal succeeds when the measurements and issuer receipt agree.
    const report=evaluate(evidence(dir));
    console.log(JSON.stringify(report,null,2));
    if(report.lost.length)process.exitCode=1;
  }else console.log(JSON.stringify(replay(),null,2));
}
