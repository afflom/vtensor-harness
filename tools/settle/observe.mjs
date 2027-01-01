// Demand reads retain their own accounting even on a port that has
// previously serviced a look-ahead job. No proof or read belongs to both.
import assert from 'node:assert/strict';
import {verifySample as original,evaluate as measure} from '../critical/observe.mjs';
import {outstanding} from '../view-owner/observe.mjs';

export function split(total,issued,early,late,peer,shared){
  for(const n of [total,issued,early,late,peer,shared])assert(Number.isSafeInteger(n)&&n>=0);
  assert(early<=issued&&issued<=total);
  assert.equal(peer,early+late);
  assert(late<=total-issued);
  assert(shared<=total-peer);
  // All receipts represented by late were unissued before the barrier.
  // Remove those before bounding the residual already-placed work.
  const pending=outstanding({total:total-late,issued,ahead:early,shared});
  return {early,late,owner:total-peer,localDemand:pending.demand,
    sharedDemandMin:pending.min,sharedDemandMax:pending.max};
}
export function partition(p){
  const views=split(p.openedViews,p.joinedViews,p.concurrentProofJobs,p.demandProofJobs,p.peerViews,p.sharedProofJobs);
  const bytes=split(p.openedBytes,p.joinedBytes,p.concurrentProofBytes,p.demandProofBytes,p.peerViewBytes,p.sharedProofBytes);
  for(const field of ['late','early','owner','localDemand'])assert.equal(views[field]===0,bytes[field]===0);
  const ownerProofs=p.proofJobs-p.peerViews-p.sharedProofJobs;
  assert(Number.isSafeInteger(ownerProofs)&&ownerProofs>=0&&p.proofJobs<=p.openedViews);
  return {views,bytes,ownerProofs};
}
export function verifySample(sample){
  original(sample);
  for(const r of Object.values(sample.runs))partition(r.pins);
  assert(sample.runs.prefill.pins.concurrentProofJobs>0);
  assert(sample.runs.trial.pins.demandProofJobs>0);
}
export function evaluate(sample,trials){
  verifySample(sample);
  const choice=measure(sample,trials);
  const ownership={};
  for(const name of Object.keys(choice.records)){
    ownership[name]=trials[name].map(({pins,worker,leafReads,traffic},i)=>{
      const r=choice.records[name][i];
      assert.equal(r.module,worker.workerSha256);
      assert.equal(traffic.sourceRuns,trials[name][0].traffic.sourceRuns);
      const physical={reads:r.reads,leafReads,restored:r.restored,resident:r.resident,
        peakRuntime:r.peakRuntime,peakTransport:r.peakTransport,capacity:r.capacity};
      if(r.module===choice.control)return physical;
      const {views,bytes,ownerProofs}=partition(pins);
      assert.equal(bytes.owner+bytes.early+bytes.late,r.reads);
      assert.equal(views.owner+views.early+views.late,leafReads);
      return {...physical,views,bytes,ownerProofs};
    });
  }
  return {...choice,ownership};
}
