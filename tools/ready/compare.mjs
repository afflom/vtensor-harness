// Compare complete requests in both temporal orders. The probe includes
// join latency inside elapsedMs. Neither a loan nor its return is disk I/O.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import prior from '../../prism/loader/lifecycle.json' with {type:'json'};
import baseline from '../../prism/loader/pairs.json' with {type:'json'};
import {verifyPins} from '../pins/sample.mjs';
import {observe} from './observe.mjs';

export function compare(rows,sample){
  const order=[sample,prior,prior,sample];
  assert(rows.length>0&&rows.length%order.length===0);
  const results={control:[],candidate:[]};
  for(const [i,r] of rows.entries()){
    const model=order[i%order.length];
    assert.deepEqual(r.worker,model.worker);
    assert.equal(r.binding,identity(model.binding.modules));
    assert.deepEqual(r.usage,prior.runs.prefill.usage);
    assert.deepEqual(r.scores,prior.runs.prefill.scores);
    for(const key of ['sourceBytes','verifiedBytes','loaderBytes','leafReads','transportPeakBytes',
      'routingWidth','rowProofBytes','rowProofReads','verificationBytes'])assert.equal(r[key],baseline[0][key],key);
    assert.equal(rows[0].workers,r.workers);
    const p=r.pins;
    verifyPins(p);
    assert.equal(p.proofJobs,r.leafReads);
    assert.equal(p.operandEarlyBytes,r.sourceBytes-r.rowProofReads);
    assert.equal(p.operandAbandonedBytes,0);
    assert.equal(p.operandPlacedBytes,p.operandCommittedBytes);
    if(model===sample){
      observe(p);
      assert.equal(p.withdrawnBytes,0);
      assert.equal(p.transportProducts,r.leafReads);
      assert(p.joinedBytes>0&&p.joinedBytes<=p.operandEarlyBytes);
      assert(p.transportColumns>p.transportProducts);
      assert(p.sharedProofJobs+p.concurrentProofJobs<=p.proofJobs);
      assert(p.sharedProofBytes+p.concurrentProofBytes<=p.operandEarlyBytes);
    }
    for(const k of ['elapsedMs','readyMs','wallMs','localMicros','hashMicros'])
      assert(Number.isFinite(r[k])&&r[k]>0);
    assert(r.wallMs>=r.elapsedMs+r.readyMs);
    results[model===sample?'candidate':'control'].push(r);
  }
  function summarize(list){
    const mean=key=>list.reduce((n,r)=>n+r[key],0)/list.length;
    return Object.fromEntries(['elapsedMs','localMicros','readyMs','wallMs','hashMicros'].map(k=>[k,mean(k)]));
  }
  const {candidate,control}=results;
  return {control:summarize(control),candidate:summarize(candidate),
    deltas:candidate.map((r,i)=>({elapsedMs:r.elapsedMs-control[i].elapsedMs,wallMs:r.wallMs-control[i].wallMs,
      materializationMicros:r.localMicros-control[i].localMicros}))};
}
