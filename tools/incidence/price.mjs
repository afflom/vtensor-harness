import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {read,resolve,prepare} from './compile.mjs';
import {admission} from './acquisition.mjs';
import {bounded} from './bounded.mjs';
import parent from '../../prism/cover/equivalence.json' with {type:'json'};

const initial=['gather','family','family','gather','bounded','bounded'];
const confirm=['bounded','gather','family','family','gather','bounded'];
const alternatives=[...new Set(initial)];
const contracts=['onset','complete'];
export function domain(dir){
  const trace=read(dir,'trace'),map=read(dir,'map'),stream=read(dir,'stream');
  const graph=resolve(trace,map,stream);
  assert.deepEqual(graph.results,read(dir,'results'));
  const expected=graph.families.flatMap(f=>f.leaves.map(({at,id,start,end})=>[at,graph.records[id].key,end-start]));
  const order=identity(expected);
  const plans=Object.fromEntries(alternatives.map(arm=>{
    const plan=arm==='bounded'?bounded(graph,trace.counts):prepare(graph,trace.counts,arm==='family');
    const cost=admission(plan);
    assert.equal(cost.bytes,graph.results.bytes);
    if(arm==='gather')assert.equal(cost.reads,graph.results.sameGather);
    if(arm==='family')assert.equal(cost.reads,graph.results.batchReads);
    return [arm,{plan:identity(plan),cost}];
  }));
  return {trace,map,stream,order,plans,results:graph.results};
}

export function inspect(data,rows,schedule){
  const {order,plans,results,trace:{counts}}=data;
  assert.deepEqual(rows.map(x=>x.arm),schedule);
  assert.equal(new Set(rows.map(identity)).size,rows.length);
  for(const row of rows){
    const {stats,arm}=row;
    assert.equal(row.plan,plans[arm].plan);
    assert.equal(row.order,order);
    for(const [key,v] of Object.entries(plans[arm].cost))assert.equal(stats[key],v);
    assert.equal(stats.checks,counts.proofJobs);
    assert.equal(stats.proofBytes,results.proofBytes);
    assert.equal(stats.visits,results.reads);
    assert.equal(stats.copied,results.bytes);
    for(const x of [row.planMs,row.elapsedMs,stats.firstMs,stats.readMs,stats.copyMs,stats.proofMs])
      assert(Number.isFinite(x)&&x>0);
    assert(stats.firstMs<=row.elapsedMs&&stats.readMs+stats.copyMs+stats.proofMs<=row.elapsedMs);
    for(const p of [row.initial,row.final])assert(Number.isSafeInteger(p.backingStorageSize)&&p.backingStorageSize>=0);
    for(const p of [row.before,row.after]){
      assert(Number.isSafeInteger(p.free)&&p.free>=0);
      assert(p.load.length&&p.load.every(v=>Number.isFinite(v)&&v>=0));
    }
  }
  return rows;
}
function observations(rows){
  return Object.fromEntries(alternatives.map(arm=>{
    const trials=rows.filter(r=>r.arm===arm);
    const mean=f=>trials.reduce((a,r)=>a+f(r),0)/trials.length;
    return [arm,{n:trials.length,onset:mean(r=>r.stats.firstMs),complete:mean(r=>r.planMs+r.elapsedMs),
      scheduling:mean(r=>r.planMs),read:mean(r=>r.stats.readMs),copy:mean(r=>r.stats.copyMs),
      verify:mean(r=>r.stats.proofMs)}];
  }));
}
export function decide(data,first,last){
  inspect(data,first.concat(last),initial.concat(confirm));
  const all=first.concat(last);
  const comparisons={initial:observations(first),confirmation:observations(last),pooled:observations(all)};
  const headroom=data.trace.counts.poolCapacityBytes-data.trace.counts.poolPeakBytes;
  const eligibility={};
  for(const arm of alternatives.slice(1)){
    const evidence={};
    for(const name of ['confirmation','pooled']){
      const values=comparisons[name];
      evidence[name]=contracts.map(clock=>({workload:arm,clock,pairs:values.gather.n,
        control:values.gather[clock],candidate:values[arm][clock]}));
    }
    const gate=compileGate(evidence)(evidence);
    const {prepared,peak}=data.plans[arm].cost;
    const displacement=Math.max(0,prepared-headroom);
    eligibility[arm]={gate,displacement,withinRecordedSlack:displacement===0&&peak<=data.results.limit};
  }
  return {headroom,comparisons,eligibility};
}

export function input(dir){
  const data=domain(dir);
  const first=inspect(data,initial.map((_,i)=>read(dir,i<4?'initial-'+i:'bounded-'+(i-4))),initial);
  const sources=['prism/obligations/incidence.mjs','prism/obligations/partition.mjs','prism/obligations/support.mjs',
    'tools/column-domain/resolve.mjs','tools/volume/probe.mjs','tools/probe-browser.mjs','tools/demand/mappings.mjs',
    'src/prism/payload.mjs','prism/verifier.json','prism/tensor-layout.json','prism/experts.json','prism/volume/pin.json',
    ...['acquisition.mjs','bounded.mjs','capture.mjs','compile.mjs','limited.mjs','trial.mjs','price.mjs','measure.sh']
      .map(s=>'tools/incidence/'+s)];
  const graph=validate({action:'create',initialCredits:parent.checkpoint.credits,steps:[
    {id:'original',requires:[],payloadKappa:identity({data,first})},
    {id:'reverse',requires:['original'],payloadKappa:identity({sources:sources.map(s=>[s,identity(readFileSync(s,'utf8'))]),confirm})},
    {id:'confirmation',requires:['reverse'],payloadKappa:identity({contracts,required:['confirmation','pooled'],scope:'closed browser acquisition'})}
  ]});
  return {graph,data,first};
}
export function bound(dir){
  const record=input(dir);
  assert.deepEqual(record.graph,read(dir,'protocol-graph'));
  const protocol=check(record.graph,read(dir,'protocol'));
  return {...record,protocol};
}
export function evaluate(dir){
  const {data,first,protocol}=bound(dir);
  const last=confirm.map((_,i)=>read(dir,'confirm-'+i));
  return {data,first,last,protocol,result:decide(data,first,last)};
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare')writeRecord(join(dir,'protocol-graph.json'),input(dir).graph);
  else if(action==='bound')console.log(bound(dir).protocol);
  else{
    const {result}=evaluate(dir);
    writeRecord(join(dir,'decision.json'),result);
    console.log(result);
  }
}
