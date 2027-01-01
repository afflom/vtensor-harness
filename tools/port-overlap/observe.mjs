import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {verifySample as verifyPrevious} from '../cut-price/observe.mjs';
import {partition} from '../settle/observe.mjs';
import {derive} from './lower.mjs';
const {sensitivity}=await import("../visit-price/observe.mjs");
import control from '../../prism/linear-use/lifecycle.json' with {type:'json'};

// The imported cut-price validator already bound settle to the current
// WASM and worker. Use that module instance, including its control checks.
// A suffix using the measured concurrent plan does not bid on a sibling.
const release=await import('../settle/observe.mjs?cut-price='+control.wasmSha256);

export function inspect({pins:p,localBytes,leafReads}){
  const {bytes,views}=partition(p);
  assert.equal(bytes.early+bytes.late+bytes.owner,localBytes);
  assert.equal(views.early+views.late+views.owner,leafReads);
  for(const [n,total] of [[p.overlapJobs,views.early],[p.overlapBytes,bytes.early]]){
    assert(Number.isSafeInteger(n)&&n>=0&&n<=total);
    if(n)assert(n<total);
  }
  assert.equal(p.overlapJobs===0,p.overlapBytes===0);
  assert.equal(p.issuedBytes,p.joinedBytes+p.withdrawnBytes);
  assert.equal(p.operandPins,p.operandDrains);
  assert.equal(p.operandAbandonedBytes,0);
  assert.equal(p.proofTransfers+p.proofReturns,0);
  return {views,bytes,overlap:p.overlapJobs,overlapBytes:p.overlapBytes};
}
export function verifySample(sample){
  verifyPrevious(sample);
  for(const r of Object.values(sample.runs))inspect(r);
}
export function evaluate(sample,rows){
  verifySample(sample);
  const basis=release.evaluate(sample,rows);
  assert.equal(basis.control,control.worker.workerSha256);
  const workloads={},partitions={};
  for(const [task,runs] of Object.entries(rows)){
    assert.equal(new Set(runs.map(r=>identity(r))).size,runs.length);
    partitions[task]=[];
    workloads[task]=runs.map(r=>{
      assert.equal(r.verificationBytes,runs[0].verificationBytes);
      const candidate=r.worker.workerSha256===basis.candidate;
      if(candidate)partitions[task].push(inspect(r));
      return {candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs,readyMs:r.readyMs};
    });
  }
  assert(Object.values(partitions).flat().some(p=>p.overlap>0),'No executed overlap');
  const decision=select(workloads);
  assert.deepEqual(decision.observations,basis.observations);
  const withheld=sensitivity(workloads);
  const comparisons={fresh:decision.observations};
  for(const [task,groups] of Object.entries(withheld))
    groups.forEach((x,i)=>comparisons[task+'-without-'+i]=x);
  const gate=compileGate(comparisons)(comparisons);
  assert(!gate.eligible||decision.promote);
  return {...basis,partitions,placement:decision.placement,withheld,gate,
    promote:gate.eligible,selected:gate.eligible?basis.candidate:basis.control};
}
export function witness(){
  const {slot}=derive(),map=Function('index','ports',slot);
  const {workers}=control.activation;
  const evidence=[];
  for(let n=1;n<=workers;n++){
    for(let count=n;count<=workers;count++){
      const ports=Array.from({length:n},(_,i)=>i),loads=ports.map(()=>0);
      for(let i=0;i<count;i++)loads[map(i,ports)]++;
      assert.equal(Math.max(...loads),Math.ceil(count/n));
      assert.equal(Math.min(...loads),Math.floor(count/n));
      assert.equal(loads.reduce((a,b)=>a+b),count);
      evidence.push({count,loads});
    }
  }
  return evidence;
}
