import assert from 'node:assert/strict';
import {join} from 'node:path';
import {protocol,clocks,tasks,phases,variants} from './protocol.mjs';
import {ledger} from '../../prism/obligations/proof-ledger.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import previous from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
const {graph,sources,read}=await import('../headers/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');

const ownership=ledger();
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const positive=x=>Number.isFinite(x)&&x>0;
export function audit(row,arm,task,owner){
  const ref=read('prism/ordered',task);
  assert.equal(row.arm,arm);
  assert.equal(row.task,task);
  assert.equal(row.binding,identity(arm==='candidate'?owner:previous.binding));
  assert.equal(row.volume,true);
  for(const k of ['workers','routing','available','provider','usage','loaderBytes','preflight','joint','unconfirmed'])
    assert.deepEqual(row[k],ref[k],k);
  assert.equal(row.usage.cached,0);
  if(task==='prefill'){
    assert.deepEqual(row.scores,ref.scores);
    assert.equal(row.sourceBytes,ref.sourceBytes);
  }else{
    assert.equal(row.text,ref.text);
    assert(positive(row.firstMs)&&row.firstMs<row.elapsedMs);
  }
  for(const k of ['wallMs','readyMs','elapsedMs'])assert(positive(row[k]));
  assert(row.readyMs+row.elapsedMs<=row.wallMs);
  for(const k of ['leafReads','sourceBytes','runtimePeakBytes','verificationBytes','transportPeakBytes'])
    assert(natural(row[k])&&row[k]>0);
  const c=row.counters;
  for(const v of Object.values(c))assert(natural(v));
  for(const k of ['proofJobs','proofLanes','localUniqueBytes','transportColumns','routeMacs','routeCoefficients'])
    assert.equal(c[k],ref.counters[k],k);
  assert(c.poolPeakBytes<=c.poolCapacityBytes);
  assert.equal(c.proofTransfers,c.proofReturns);
  assert.equal(c.operandPins,c.operandDrains);
  assert.equal(c.peerViews,c.concurrentProofJobs+c.demandProofJobs);
  assert.equal(c.operandEarlyBytes,c.localBytes);
  const account=ownership.resolve({...c,leafReads:row.leafReads,sourceBytes:row.sourceBytes});
  return {...account,placedPeerProofs:c.sharedProofJobs,readPeerProofs:c.peerViews,
    retiredBytes:c.poolRetiredBytes,transportBytes:row.sourceBytes,
    numericalMacs:c.routeMacs,peakRuntimeBytes:row.runtimePeakBytes,peakPoolBytes:c.poolPeakBytes};
}

// Charge end-to-end observations on their own clocks. The time spent on
// reads, proof service and displacement can overlap. Do not add them.
export function price(rows){
  const observations=phases=>Object.fromEntries(tasks.map(task=>[task,
    phases.flatMap(phase=>rows[phase].filter(r=>r.task===task)
      .map(r=>({...r,candidate:r.arm==='candidate',afterFirstMs:r.elapsedMs-r.firstMs})))]));
  const results={};
  for(const [scope,names] of [...Object.keys(phases).map(p=>[p,[p]]),['combined',Object.keys(phases)]]){
    const workloads=observations(names);
    const {placement,observations:base}=select(workloads);
    const endpoints=base.slice();
    for(const task of tasks)for(const clock of clocks[task]){
      if(base.some(e=>e.workload===task&&e.clock===clock))continue;
      const mean=arm=>workloads[task].filter(r=>r.arm===arm).reduce((sum,r)=>sum+r[clock],0)/names.length;
      endpoints.push({workload:task,clock,pairs:names.length,control:mean('control'),candidate:mean('candidate')});
    }
    results[scope]={placement,endpoints};
  }
  const checks=Object.fromEntries(Object.entries(results).map(([k,v])=>[k,v.endpoints]));
  return {results,gate:compileGate(checks)(checks)};
}
export function comparison(dir){
  const owner=read(dir,'owner');
  const rows={},ledger=[];
  for(const [phase,order] of Object.entries(phases)){
    rows[phase]=[];
    for(const task of tasks)for(const arm of order){
      const r=read(dir,[phase,arm,task].join('-'));
      ledger.push({phase,task,arm,...audit(r,arm,task,owner)});
      rows[phase].push(r);
    }
  }
  return {rows,ledger,price:price(rows)};
}
export async function verify(dir,action){
  const agreement=await protocol(dir);
  const code=sources(['prism/obligations/proof-ledger.mjs','prism/obligations/evaluate.mjs','tools/proof-owner/verify.mjs','tools/proof-owner/qualify.sh',
    'test/browser-proof-owner.test.mjs','test/browser-proof-owner-worker.test.mjs','test/browser-pins.test.mjs',
    'test/browser-proof-owner-receipt.test.mjs','tools/occupancy/settle.mjs','tools/headers/verify.mjs']);
  const steps=[['protocol',[],{agreement,code,volume:pin.volume,ledger:ownership.key}]];
  const decisions={};
  for(const kind of variants){
    const root=join(dir,kind);
    const lifecycle=read(root,'check-candidate-lifecycle');
    history(lifecycle);
    const errors=['damage','gap'].map(task=>{
      const observed=read(root,'check-candidate-'+task);
      assert.deepEqual(observed,read('prism/headers',task));
      return observed;
    });
    const {rows,ledger,price}=comparison(root);
    const guard=kind+'.integrity',evidence=kind+'.observations';
    steps.push([guard,['protocol'],{errors,lifecycle}],[evidence,[guard],{rows,ledger}],
      [kind,[evidence],price]);
    decisions[kind]={ledger,...price};
  }
  const plan=graph(steps);
  if(action==='issue'){
    writeRecord(join(dir,'equivalence.json'),await issue(plan));
    writeRecord(join(dir,'decision.json'),decisions);
  }
  assert.deepEqual(read(dir,'decision'),decisions);
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
