import assert from 'node:assert/strict';
import {verifySample as verifyJoins,checkJoins} from '../joins/observe.mjs';
import {receiptBytes} from '../direct/shared.mjs';
import {extra} from './definition.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {sensitivity} from '../direct/observe.mjs';
export {sensitivity};
import {decision} from '../joins/promote.mjs';
import previous from '../../prism/joins/lifecycle.json' with {type:'json'};
export function audit(p,elapsedMs){
  checkJoins(p,elapsedMs);
  for(const key of Object.values(extra))assert(Number.isSafeInteger(p[key])&&p[key]>=0,key);
  assert.equal(p.directIssuedJobs,p.concurrentProofJobs+p.currentJobs);
  assert.equal(p.directIssuedBytes,p.directAcceptedBytes);
  assert.equal(p.directAcceptedBytes,p.concurrentProofBytes+p.currentBytes);
  assert.equal(p.directRevokedBytes,0);
  assert(p.capacityJoins<=p.mixedDescriptors&&p.mixedDescriptors<=p.transportFrontiers);
  assert(p.currentJobs+p.sharedProofJobs+p.concurrentProofJobs<=p.proofJobs);
  assert(p.currentBytes+p.sharedProofBytes+p.concurrentProofBytes<=p.operandEarlyBytes);
  assert.equal(p.currentJobs===0,p.currentBytes===0);
  assert(p.directReadyJobs<=p.directIssuedJobs);
  assert(p.directAcceptedBytes<=p.operandEarlyBytes&&p.concurrentProofBytes<=p.joinedBytes);
  assert.equal(p.directIssuedJobs===0,p.directIssuedBytes===0);
  if(!p.directIssuedJobs)assert.equal(p.directJoinMicros,0);
  assert(p.directJoinMicros<=elapsedMs*1000+p.transportProducts/2);
}
export function verifySample(sample){
  verifyJoins(sample);
  for(const {pins,elapsedMs} of Object.values(sample.runs))audit(pins,elapsedMs);
  const p=sample.runs.prefill.pins;
  assert(p.concurrentProofJobs&&p.directReadyJobs&&p.directAcceptedBytes&&p.currentJobs);
}

// The gather owner serializes materializations. Each interval ends at
// its last payload and includes any service completed before that point.
// Lead time, copy, hashing and direct completion can overlap both sides
// of this partition. Keep them out of the sum.
export function account(row){
  const {elapsedMs,wallMs,pins:p}=row;
  const outsideInferenceMs=wallMs-elapsedMs;
  const throughLastPayloadMs=p.transportWaitMicros/1000;
  const remainingMs=elapsedMs-throughLastPayloadMs;
  assert([outsideInferenceMs,throughLastPayloadMs,remainingMs].every(n=>Number.isFinite(n)&&n>=0));
  return {outsideInferenceMs,throughLastPayloadMs,remainingMs};
}

export function evaluate(sample,trials){
  const workloads={},costs={},sensitivityByTask={};
  const forward=[sample,previous,previous,sample];
  const order=[...forward,...forward.map(x=>x===sample?previous:sample)];
  for(const [name,expected] of [['prefill',previous.runs.prefill],['generation',previous.runs.trial]]){
    const rows=trials[name];
    assert.equal(rows.length,order.length);
    workloads[name]=rows.map((r,i)=>{
      const version=order[i],candidate=version===sample,p=r.pins;
      assert.deepEqual(r.worker,version.worker);
      assert.equal(r.binding,identity(version.binding.modules));
      assert.deepEqual(r.scores,expected.scores);
      assert.deepEqual(r.usage,expected.usage);
      assert.equal(r.usage.cached,0);
      for(const state of [r.before,r.after]){
        assert(Number.isSafeInteger(state.freeBytes)&&state.freeBytes>=0);
        assert(state.load.length&&state.load.every(n=>Number.isFinite(n)&&n>=0));
      }
      assert(r.readyMs>0&&r.wallMs>=r.readyMs+r.elapsedMs);
      for(const key of ['workers','verifiedBytes','loaderBytes','routingWidth','rowProofBytes','transportPeakBytes'])
        assert.equal(r[key],rows[0][key],key);
      for(const key of ['hashMicros','waitMicros','localMicros'])assert(Number.isSafeInteger(r[key])&&r[key]>=0,key);
      for(const key of ['sourceBytes','leafReads','runtimePeakBytes','transportPeakBytes'])
        assert(Number.isSafeInteger(r[key])&&r[key]>0,key);
      for(const key of ['transportColumns','transportProducts','routeMacs','routeCoefficients'])
        assert.equal(p[key],expected.pins[key],key);
      verifyPins(p);
      assert.equal(p.operandAbandonedBytes,0);
      assert.equal(p.operandPlacedBytes,p.operandCommittedBytes);
      if(candidate)audit(p,r.elapsedMs);
      else checkJoins(p,r.elapsedMs);
      if(name==='prefill'){
        assert.equal(r.sourceBytes,rows[0].sourceBytes);
        assert.equal(r.leafReads,rows[0].leafReads);
        if(candidate)assert(p.concurrentProofJobs&&p.directAcceptedBytes);
      }
      return {candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
    });
    sensitivityByTask[name]=sensitivity(rows,sample.worker.workerSha256);
    costs[name]={};
    for(const [key,version] of Object.entries({candidate:sample,control:previous})){
      const group=rows.filter((_,i)=>order[i]===version);
      const mean=read=>group.reduce((sum,r)=>sum+read(r),0)/group.length;
      const peak=key=>Math.max(...group.map(r=>r[key]));
      const partition=group.map(account);
      const clocks=Object.fromEntries(Object.keys(partition[0]).map(k=>
        [k,partition.reduce((sum,r)=>sum+r[k],0)/partition.length]));
      costs[name][key]={
        clocks,
        sourceBytes:mean(r=>r.sourceBytes),routedMacs:mean(r=>r.pins.routeMacs),
        products:mean(r=>r.pins.transportProducts),columns:mean(r=>r.pins.transportColumns),
        coefficients:mean(r=>r.pins.routeCoefficients),
        transportWaitMicros:mean(r=>r.pins.transportWaitMicros),hashMicros:mean(r=>r.hashMicros),
        // Cumulative allocation and traffic are distinct from peak live bytes.
        receiptAllocationBytes:version===sample?mean(r=>r.pins.directIssuedJobs*receiptBytes):0,
        returnedOperandBytes:version===sample?0:mean(r=>r.pins.concurrentProofBytes),
        placedBytes:mean(r=>r.pins.operandPlacedBytes),advanceProofBytes:mean(r=>r.pins.concurrentProofBytes),
        proofJobs:mean(r=>r.pins.proofJobs),sharedProofJobs:mean(r=>r.pins.sharedProofJobs),
        transportLeadMicros:mean(r=>r.pins.transportLeadMicros),
        advanceJobs:mean(r=>r.pins.concurrentProofJobs),
        placementMicros:mean(r=>r.pins.operandPlaceMicros),
        ...(version===sample?Object.fromEntries(Object.values(extra).map(k=>[k,mean(r=>r.pins[k])])):{}),
        runtimePeakBytes:peak('runtimePeakBytes'),transportPeakBytes:peak('transportPeakBytes')
      };
    }
  }
  const verdict=decision(workloads);
  const control=previous.worker.workerSha256,candidate=sample.worker.workerSha256;
  assert.notEqual(control,candidate);
  return {control,candidate,...verdict,selected:verdict.promote?candidate:control,costs,sensitivityByTask};
}
