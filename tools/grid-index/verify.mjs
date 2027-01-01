import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../quotient/price.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {assess} from '../scaled/verify.mjs';
import {partition} from '../settle/observe.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {meter,exposure} from './meter.mjs';
import {protocol} from './confirm.mjs';
import {lower} from './lower.mjs';
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
import authority from '../../prism/quotient/timing.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));

export function verifyImage(image,ops){
  const {proof}=lower();
  assert.deepEqual(image.proof,proof);
  const {code,banks,words,grid}=proof.domain;
  assert.equal(image.addresses,banks*words*code**2);
  assert.equal(image.cases,code*(words*words*grid+2));
  const bytes=words*Uint16Array.BYTES_PER_ELEMENT;
  assert.equal(image.originalBytes,bytes+words*(words*grid+bytes));
  assert.equal(image.candidateBytes,image.originalBytes);
  for(const name of ['prism_compact_s','prism_compact_xxs']){
    const a=ops.control[name],b=ops.candidate[name];
    for(const record of [a,b]){
      assert(Object.values(record).every(n=>Number.isSafeInteger(n)&&n>0));
      assert(record['i32x4.dot_i16x8_s']>0);
    }
    for(const key of ['i32x4.dot_i16x8_s','i16x8.mul'])assert.equal(a[key],b[key]);
    assert.equal(b['i16x8.extract_lane_u'],words);
    assert.equal(a['i32.load8_u']-b['i32.load8_u'],words);
  }
}
function sameDemand(run,workload){
  const target=parent.runs[workload==='generation'?'trial':'prefill'];
  verifyRun(run,target);
  assert.equal(run.operands,target.operands);
  assert.equal(run.usage.cached,0);
  checkJoins(run.pins,run.elapsedMs);
  partition(run.pins);
  for(const field of ['routeMacs','transportProducts','transportColumns','routeCoefficients'])
    assert.equal(run.pins[field],target.pins[field]);
}

// Keep row exposure at its measured geometry. An unweighted total of
// fixture times is not a price for the provider's actual mix of columns.
export function geometry({observations}){
  const shapes=new Map();
  for(const {leaf,width,rows,suffix,columns,times} of observations){
    const key=identity({leaf,width,rows,suffix});
    if(!shapes.has(key))shapes.set(key,{leaf,width,rows,suffix,prices:[]});
    const {prices}=shapes.get(key);
    assert.equal(columns,prices.length+1);
    const [control,candidate]=times.map(costs=>costs.reduce((a,b)=>a+b,0)/costs.length);
    prices.push({columns,control,candidate});
  }
  return [...shapes.values()].map(shape=>({...shape,
    faster:shape.prices.filter(p=>p.candidate<p.control).length}));
}

export function compare(dir,workloads={prefill:read(dir,'prefill'),generation:read(dir,'generation')}){
  const image=read(dir,'image'),ops=read(dir,'instructions'),rows=read(dir,'rows');
  verifyImage(image,ops);

  const verdict=assess(rows,workloads);
  const strata=geometry(rows);
  assert.deepEqual(rows.providers[0].stats,rows.providers[1].stats);
  assert.equal(strata.length,verdict.geometries);
  assert.equal(new Set(strata.map(x=>x.leaf)).size,strata.length);
  assert.equal(verdict.control,parent.wasmSha256);
  const seen=new Set();
  const costs={};
  for(const [name,runs] of Object.entries(workloads)){
    costs[name]=runs.map(r=>{
      sameDemand(r,name);
      assert(!Object.hasOwn(r,'support'));
      const key=identity(r);
      assert(!seen.has(key),'Repeated launch');seen.add(key);
      assert(r.workers===workloads.prefill[0].workers&&r.workers>0);
      for(const snapshot of [r.before,r.after]){
        assert(Number.isSafeInteger(snapshot.free)&&snapshot.free>=0);
        assert(snapshot.load.length&&snapshot.load.every(x=>Number.isFinite(x)&&x>=0));
      }
      return {module:r.module,reader:r.sourceBytes,first:r.firstReadBytes,prior:r.crossReadBytes,
        repeated:r.withinReadBytes,proof:r.rowProofReads,other:r.otherSourceBytes,
        logicalProducts:r.pins.routeMacs,coefficients:r.pins.routeCoefficients,
        transportPeak:r.transportPeakBytes,runtimePeak:r.runtimePeakBytes,capacity:r.poolCapacityBytes,
        waitUs:r.waitMicros,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
    });
  }
  return {image,ops,rows,workloads,selection:{...verdict,costs,strata}};
}
export function evaluate(dir){
  const original=compare(dir);
  const commitment=check(protocol(original),read(dir,'protocol'));
  const second={},all={};
  for(const [name,runs] of Object.entries(original.workloads)){
    second[name]=read(join(dir,'confirmation'),name);
    assert.equal(second[name].length,runs.length);
    all[name]=[...runs,...second[name]];
  }
  const independent=compare(dir,second).selection;
  const result=compare(dir,all);
  const combined=result.selection;
  const {control,candidate}=combined;
  const promote=independent.promote&&combined.promote;
  return {...result,selection:{initial:original.selection,independent,combined,commitment,
    control,candidate,promote,selected:promote?candidate:control}};
}
export function plan(dir){
  const {image,ops,rows,workloads,selection}=evaluate(dir);
  const probe=read(dir,'exposure'),program=read(dir,'meter');
  assert.deepEqual(program,meter().proof);
  assert.match(probe.module,/^[a-f0-9]{64}$/);
  assert(![selection.control,selection.candidate].includes(probe.module));
  sameDemand(probe,'prefill');
  const observed=exposure(probe);
  assert.equal(probe.workers,workloads.prefill[0].workers);
  const steps=[];
  function add(id,value,files,...requires){
    const sources=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
    steps.push({id,requires,payloadKappa:identity({value,sources})});
    return id;
  }
  const prior=add('browser',predecessor('prism/quotient'),['prism/settle/lifecycle.json','tools/quotient/price.mjs']);
  const coordinate=add('coordinate',image.proof,['tools/grid-index/lower.mjs','prism/obligations/observation.mjs',
    'prism/obligations/support.mjs','tools/scaled/lower.mjs','tools/packed-simd.rs','prism/products/packed.rs',
    'prism/products/disclosed.rs','prism/products/rows.rs','tools/interleave/lower.mjs'],prior);
  const differential=add('all-lanes',image,['tools/grid-index/addresses.mjs','tools/grid-index/check.mjs',
    'tools/scaled/check.mjs','tools/scaled/check.rs','test/browser-grid-index.test.mjs'],coordinate);
  const linked=add('linked',{ops,rows},['tools/grid-index/build.sh','tools/grid-index/inspect.sh',
    'tools/scaled/build.sh','tools/scaled/rows.mjs','tools/scaled/inspect.sh','prism/experts.json'],differential);
  const runs=Object.entries(workloads).map(([name,r])=>add(name,r,['tools/grid-index/measure.sh',
    'tools/grid-index/trial.mjs','tools/interleave/trial.mjs','tools/scaled/trial.mjs','tools/probe-browser.mjs'],linked));
  const traffic=add('exposure',{program,probe,observed},['tools/grid-index/meter.mjs','tools/prices/demand.mjs',
    'tools/grid-index/diagnose.sh','tools/grid-index/probe.mjs','tools/quotient/probe.mjs',
    'tools/dispatch/diagnostic.mjs','tools/prices/build.sh'],linked);
  add('comparison',selection,['tools/grid-index/qualify.sh','tools/grid-index/verify.mjs',
    'tools/joins/promote.mjs','tools/scaled/verify.mjs','tools/settle/observe.mjs',
    'test/browser-grid-index-receipt.test.mjs'],...runs,traffic);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export function verify(dir){
  const {graph,selection}=plan(dir);
  assert.deepEqual(selection,read(dir,'selection'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='compare'){
    const {selection}=plan(dir);
    console.log(selection.combined.observations,selection.promote);
  }else{
    if(mode==='issue'){
      const {selection,graph}=plan(dir);
      const record=await issue(graph);
      check(graph,record);
      writeRecord(join(dir,'selection.json'),selection);
      writeRecord(join(dir,'equivalence.json'),record);
    }
    console.log(verify(dir));
  }
}
