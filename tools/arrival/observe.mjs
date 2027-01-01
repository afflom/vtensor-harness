import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {checkJoins,verifySample as verifyJoins} from '../joins/observe.mjs';
import {decision} from '../joins/promote.mjs';
import {extra} from './lower.mjs';
import control from '../../prism/joins/lifecycle.json' with {type:'json'};

// Only settled, non-withdrawn histories conserve all proof jobs. A
// withdrawn job cannot establish publication authority for another run.
export function audit(p,elapsedMs){
  checkJoins(p,elapsedMs);
  for(const key of Object.values(extra))assert(Number.isSafeInteger(p[key])&&p[key]>=0,key);
  assert.equal(p.withdrawnBytes,0);
  assert.equal(p.delegatedJobs,p.concurrentProofJobs);
  const first=Object.hasOwn(p,'firstJobs');
  if(first){
    for(const k of ['firstJobs','firstBytes'])assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
    assert.equal(p.firstJobs===0,p.firstBytes===0);
    assert(p.firstBytes+p.sharedProofBytes+p.concurrentProofBytes<=p.operandEarlyBytes);
  }
  assert.equal(p.residualJobs+p.delegatedJobs+(first?p.firstJobs:0),p.proofJobs);
  assert(p.sharedProofJobs<=p.residualJobs);
  assert.equal(p.preparedEdges,p.transportFrontiers);
  assert(p.preparedEdges<=p.arrivalGathers);
  // Disjoint intervals, rounded independently. Each prepared edge overlaps
  // the time inside the following gather and is checked independently.
  const limit=Math.ceil(elapsedMs*1000);
  assert(p.preparedMicros<=limit+p.preparedEdges/2);
  assert(p.transportLeadMicros<=p.preparedMicros+p.preparedEdges);
  assert(p.transportWaitMicros+p.settleMicros<=limit+p.arrivalGathers);
  if(!p.preparedEdges)assert.equal(p.preparedMicros,0);
  if(!p.arrivalGathers)assert.equal(p.settleMicros,0);
}
const work=['transportColumns','transportProducts','routeMacs','routeCoefficients'];
export function verifySample(sample){
  verifyJoins(sample);
  assert.notEqual(sample.worker.workerSha256,control.worker.workerSha256);
  for(const [name,run] of Object.entries(sample.runs)){
    audit(run.pins,run.elapsedMs);
    assert.equal(Object.hasOwn(run.pins,'firstJobs'),Object.values(sample.binding.operand.telemetry.fields).includes('firstJobs'));
    const expected=control.runs[name];
    assert.equal(run.operands,expected.operands);
    for(const field of work)assert.equal(run.pins[field],expected.pins[field],field);
  }
  assert(sample.runs.prefill.pins.delegatedJobs>0);
}
export function evaluate(sample,generation,prefill){
  const workloads={};
  for(const [name,rows,target] of [['generation',generation,control.runs.trial],['prefill',prefill,control.runs.prefill]]){
    const block=[sample,control,control,sample];
    const paired=Object.values(sample.binding.operand.telemetry.fields).includes('firstJobs');
    const order=paired?block.concat(block.map(v=>v===sample?control:sample)):block;
    assert.equal(rows.length,order.length);
    workloads[name]=rows.map((r,i)=>{
      const version=order[i],candidate=version===sample;
      assert.deepEqual(r.worker,version.worker);
      assert.equal(r.binding,identity(version.binding.modules));
      assert.deepEqual(r.scores,target.scores);
      assert.deepEqual(r.usage,target.usage);
      assert.equal(r.usage.cached,0);
      for(const snapshot of [r.before,r.after]){
        assert(Number.isSafeInteger(snapshot.freeBytes)&&snapshot.freeBytes>=0);
        assert(snapshot.load.length&&snapshot.load.every(x=>Number.isFinite(x)&&x>=0));
      }
      assert(r.readyMs>0&&r.wallMs>=r.elapsedMs+r.readyMs);
      for(const k of ['workers','verifiedBytes','loaderBytes','routingWidth','rowProofBytes','transportPeakBytes'])
        assert.equal(r[k],rows[0][k],k);
      for(const k of ['runtimePeakBytes','sourceBytes','transportPeakBytes','leafReads'])
        assert(Number.isSafeInteger(r[k])&&r[k]>0,k);
      verifyPins(r.pins);
      checkJoins(r.pins,r.elapsedMs);
      assert.equal(r.pins.operandAbandonedBytes,0);
      assert.equal(r.pins.operandPlacedBytes,r.pins.operandCommittedBytes);
      for(const k of work)assert.equal(r.pins[k],target.pins[k],k);
      if(candidate){
        audit(r.pins,r.elapsedMs);
        assert.equal(Object.hasOwn(r.pins,'firstJobs'),Object.values(sample.binding.operand.telemetry.fields).includes('firstJobs'));
        if(Object.hasOwn(r.pins,'firstJobs'))assert(r.pins.firstJobs>0);
      }
      if(name==='prefill'){
        assert.equal(r.sourceBytes,rows[0].sourceBytes);
        assert.equal(r.leafReads,rows[0].leafReads);
        if(candidate)assert(r.pins.delegatedJobs>0);
      }
      return {candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
    });
  }
  const result=decision(workloads);
  const incumbent=control.worker.workerSha256,candidate=sample.worker.workerSha256;
  return {incumbent,candidate,...result,selected:result.promote?candidate:incumbent};
}

// Disjoint wall intervals for a successful inference. Materialization,
// verification and worker service counters overlap these intervals and
// intentionally do not appear as additional terms in the partition.
export function timeline(row){
  const {elapsedMs,pins}=row;
  audit(pins,elapsedMs);
  const {preparedMicros,transportLeadMicros}=pins;
  return {
    issueToMatchUs:transportLeadMicros,
    matchToDispatchUs:preparedMicros-transportLeadMicros,
    outsidePreparedEdgesUs:Math.round(elapsedMs*1000)-preparedMicros
  };
}
