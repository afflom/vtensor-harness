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
import {lowerGrant} from '../../prism/obligations/proof-grant.mjs';

export function inspect({pins:p,localBytes,leafReads}){
  const {bytes,views}=partition(p);
  assert.equal(bytes.early+bytes.late+bytes.owner,localBytes);
  assert.equal(views.early+views.late+views.owner,leafReads);
  const {siblingProofJobs,siblingProofBytes,exposedProofJobs,exposedProofBytes}=p;
  for(const [subset,issued,total] of [[exposedProofJobs,siblingProofJobs,views.early],
      [exposedProofBytes,siblingProofBytes,bytes.early]]){
    assert([subset,issued].every(n=>Number.isSafeInteger(n)&&n>=0));
    assert(subset<=issued&&issued<=total);
  }
  assert.equal(siblingProofJobs===0,siblingProofBytes===0);
  assert.equal(exposedProofJobs===0,exposedProofBytes===0);
  assert.equal(siblingProofJobs===exposedProofJobs,siblingProofBytes===exposedProofBytes);
  assert(siblingProofBytes<=p.siblingIssuedBytes);
  assert.equal(p.issuedBytes,p.joinedBytes+p.withdrawnBytes);
  assert.equal(p.operandPins,p.operandDrains);
  assert.equal(p.operandAbandonedBytes,0);
  assert.equal(p.proofTransfers+p.proofReturns,0);
  return {views,bytes,siblingProofJobs,siblingProofBytes,exposedProofJobs,exposedProofBytes};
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
  assert(Object.values(partitions).flat().some(p=>p.exposedProofJobs>0),'No proof issued beyond spare processors');
  const result=rank(workloads);
  assert.deepEqual(result.observations,basis.observations);
  return {...basis,...result,partitions,selected:result.promote?basis.candidate:basis.control};
}
export function rank(workloads){
  const decision=select(workloads);
  const withheld=sensitivity(workloads);
  const comparisons={fresh:decision.observations};
  for(const [task,groups] of Object.entries(withheld))
    groups.forEach((x,i)=>comparisons[task+'-without-'+i]=x);
  const gate=compileGate(comparisons)(comparisons);
  assert(!gate.eligible||decision.promote);
  return {...decision,withheld,gate,promote:gate.eligible};
}
export function witness(){
  const {grant}=derive();
  const {lines,outputs}=lowerGrant(grant,['unverified','idle','spare']);
  const run=Function('unverified','idle','spare',[...lines,'return ['+outputs+'];'].join('\n'));
  const {available}=control.activation;
  let cases=0;
  for(let idle=0;idle<=available;idle++){
    for(let n=0;n<=available+1;n++){
      for(let spare=0;spare<=available;spare++){
        const [jobs,exposed]=run(n,idle,spare);
        assert(jobs<=idle&&jobs<=n&&(jobs===idle||jobs===n));
        assert.equal(jobs-exposed,Math.min(spare,jobs));
        cases++;
      }
    }
  }
  return {available,cases,lines,outputs};
}
