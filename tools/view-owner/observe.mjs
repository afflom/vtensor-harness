// Verify the two ownership partitions independently of the timing decision.
import assert from 'node:assert/strict';
import {verifySample as prior,evaluate as measure} from '../critical/observe.mjs';

export function partition(p){
  for(const k of ['openedViews','peerViews','openedBytes','peerViewBytes','joinedViews','joinedBytes',
    'concurrentProofJobs','concurrentProofBytes','sharedProofJobs','proofJobs'])
    assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
  assert.equal(p.peerViews,p.concurrentProofJobs);
  assert.equal(p.peerViewBytes,p.concurrentProofBytes);
  assert.equal(p.peerViews===0,p.peerViewBytes===0);
  assert(p.peerViews<=p.joinedViews&&p.joinedViews<=p.openedViews);
  assert(p.peerViewBytes<=p.joinedBytes&&p.joinedBytes<=p.openedBytes);
  const localProofs=p.proofJobs-p.sharedProofJobs-p.concurrentProofJobs;
  const ownerReadViews=p.openedViews-p.peerViews;
  const ownerViewBytes=p.openedBytes-p.peerViewBytes;
  assert(localProofs>=0&&localProofs+p.sharedProofJobs<=ownerReadViews);
  assert.equal(ownerReadViews===0,ownerViewBytes===0);
  return {ownerReadViews,ownerViewBytes,peerReadViews:p.peerViews,peerViewBytes:p.peerViewBytes,localProofs};
}
// Advance proofs have already consumed their view. Only the other issued
// reads could also appear in the subsequent in-place verification jobs.
// Intersect the remaining domains in each measure without assuming uniform
// strides, independent demands or simultaneous availability of a peer.
export function outstanding({total,issued,ahead,shared}){
  for(const n of [total,issued,ahead,shared])assert(Number.isSafeInteger(n)&&n>=0);
  assert(ahead<=issued&&issued<=total&&shared<=total-ahead);
  const demand=total-issued;
  return {demand,min:Math.max(0,shared-(issued-ahead)),max:Math.min(shared,demand)};
}
export function evidence(p){
  return {
    views:outstanding({total:p.openedViews,issued:p.joinedViews,ahead:p.concurrentProofJobs,shared:p.sharedProofJobs}),
    bytes:outstanding({total:p.openedBytes,issued:p.joinedBytes,ahead:p.concurrentProofBytes,shared:p.sharedProofBytes})
  };
}
export function verifySample(sample){
  prior(sample);
  for(const r of Object.values(sample.runs))partition(r.pins);
  assert(sample.runs.prefill.pins.peerViews>0);
}
export function evaluate(sample,trials){
  verifySample(sample);
  const choice=measure(sample,trials);
  const ownership={};
  for(const name of Object.keys(choice.records)){
    ownership[name]=trials[name].map(({pins,worker},i)=>{
      const r=choice.records[name][i];
      assert.equal(r.module,worker.workerSha256);
      // Record residency separately from capacity and elapsed time. Repeated
      // reads can arise from displacement. Never treat every read as a miss.
      const pressure={restored:r.restored,resident:r.resident,capacity:r.capacity,
        peakRuntime:r.peakRuntime,peakTransport:r.peakTransport};
      if(r.module===choice.control)return {...pressure,ownerReadViews:trials[name][i].leafReads,
        ownerViewBytes:r.reads,peerReadViews:0,peerViewBytes:0};
      const views=partition(pins);
      assert.equal(views.peerViewBytes+views.ownerViewBytes,r.reads);
      return {...pressure,...views,subsequentProof:evidence(pins)};
    });
  }
  return {...choice,ownership};
}
