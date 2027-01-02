import assert from 'node:assert/strict';
import {verifySample as previous} from '../cut-price/observe.mjs';
import {partition} from '../settle/observe.mjs';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
const {sensitivity}=await import('../visit-price/observe.mjs');
import control from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const release=await import('../settle/observe.mjs?cut-price='+control.wasmSha256);

export function account(p,candidate){
  const {views,bytes}=partition(p);
  if(candidate){
    for(const n of [p.reclaimedBytes,p.advanceJobs,p.advanceBytes,p.advanceMicros])assert(Number.isSafeInteger(n)&&n>=0);
    assert(p.advanceJobs<=views.early&&p.advanceBytes<=bytes.early&&p.advanceMicros<=p.destinationMicros);
    assert(p.reclaimedBytes<=p.advanceBytes);
    assert.equal(p.destinationJobs,views.late+p.advanceJobs);
    assert.equal(p.destinationBytes,bytes.late+p.advanceBytes);
    assert(Number.isSafeInteger(p.destinationMicros)&&p.destinationMicros>=0);
    assert(p.destinationMicros<=p.operandPlaceMicros);
  }else assert.equal(p.destinationJobs,undefined);
  const direct=candidate?p.destinationBytes:0;
  const remote=candidate?p.destinationMicros:0;
  assert(p.operandPlacedBytes>=direct&&p.peerViewBytes>=direct);
  assert.equal(p.operandPins,p.operandDrains);
  assert.equal(p.operandAbandonedBytes,0);
  return {direct,returned:p.peerViewBytes-direct,placed:p.operandPlacedBytes,
    ownerUs:p.operandPlaceMicros-remote,peerUs:remote};
}
export function verifySample(sample){
  previous(sample);
  for(const r of Object.values(sample.runs))account(r.pins,true);
}
export function evaluate(sample,rows){
  verifySample(sample);
  const basis=release.evaluate(sample,rows);
  assert.equal(basis.control,control.worker.workerSha256);
  const costs={},workloads={};
  for(const [task,runs] of Object.entries(rows)){
    costs[task]=[];
    workloads[task]=runs.map(({worker,pins,elapsedMs,wallMs,readyMs})=>{
      const candidate=worker.workerSha256===basis.candidate;
      costs[task].push(account(pins,candidate));
      return {candidate,elapsedMs,wallMs,readyMs};
    });
    assert(costs[task].some(r=>r.direct>0),'No exercised destination');
  }
  const decision=select(workloads);
  assert.deepEqual(decision.observations,basis.observations);
  const withheld=sensitivity(workloads),checks={fresh:decision.observations};
  for(const [name,cases] of Object.entries(withheld))
    cases.forEach((trial,i)=>checks[name+'-without-'+i]=trial);
  const gate=compileGate(checks)(checks);
  return {...basis,costs,withheld,gate,promote:gate.eligible,selected:gate.eligible?basis.candidate:basis.control};
}
