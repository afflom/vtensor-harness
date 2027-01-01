// Qualification compares complete work with the matched control. Durations
// of overlapping spans cannot be added to elapsed time. The source and
// placement terms are checked independently of the clock.
import assert from 'node:assert/strict';
import {verifyPins} from '../pins/sample.mjs';
import baseline from '../../prism/loader/lifecycle.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export function costEvidence(rows,isolated){
  const sample=rows[0];
  assert.equal(isolated.length,rows.length);
  const observations=[];
  for(let i=0;i<rows.length;i++){
    const read=isolated[i],joined=rows[i];
    verifyPins(read.pins);
    assert.deepEqual(read.usage,joined.usage);
    assert.deepEqual(read.scores,joined.scores);
    for(const field of ['sourceBytes','loaderBytes','transportPeakBytes','verificationBytes','workers','leafReads'])
      assert.equal(read[field],joined[field],field);
    for(const field of ['proofJobs','operandPlacedBytes','operandCommittedBytes','operandAbandonedBytes'])
      assert.equal(read.pins[field],joined.pins[field],field);
    const candidate=joined.worker.workerSha256===sample.worker.workerSha256;
    if(candidate){
      assert.notEqual(read.worker.workerSha256,joined.worker.workerSha256);
      assert.notEqual(read.worker.workerSha256,baseline.worker.workerSha256);
      assert.equal(read.worker.workerSha256,isolated[0].worker.workerSha256);
      assert.equal(read.pins.joinedBytes,joined.pins.joinedBytes);
      assert.equal(read.pins.transportColumns,joined.pins.transportColumns);
      assert.equal(read.pins.transportProducts,joined.pins.transportProducts);
      assert.equal(read.pins.proofTransfers,0);
      assert(read.pins.sharedProofBytes>0&&read.pins.sharedProofBytes<=read.pins.operandEarlyBytes);
    }else{
      assert.deepEqual(read.worker,baseline.worker);
      assert.equal(read.binding,identity(baseline.binding.modules));
    }
    const metrics=trial=>{
      const {elapsedMs,wallMs,localMicros}=trial;
      assert(elapsedMs>0&&wallMs>=elapsedMs&&localMicros>0&&localMicros<=elapsedMs*1000);
      return {elapsedMs,wallMs,materializationMicros:localMicros};
    };
    observations.push({candidate,isolated:metrics(read),concurrent:metrics(joined)});
  }
  return observations;
}
