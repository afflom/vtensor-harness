import assert from 'node:assert/strict';
import {verifyRun} from '../interleave/observe.mjs';
import {fields} from './lower.mjs';
import previous from '../../prism/loader/lifecycle.json' with {type:'json'};
export function observe(pins){
  for(const key of Object.values(fields))assert(Number.isSafeInteger(pins[key])&&pins[key]>=0,key);
  assert.equal(pins.issuedBytes,pins.joinedBytes+pins.withdrawnBytes);
  assert(pins.joinedBytes<=pins.operandEarlyBytes);
  assert.equal(pins.proofTransfers,0);
  assert.equal(pins.proofReturns,0);
  assert(pins.sharedProofJobs<=pins.proofJobs);
  assert(pins.sharedProofJobs+pins.concurrentProofJobs<=pins.proofJobs);
  assert(pins.sharedProofBytes+pins.concurrentProofBytes<=pins.operandEarlyBytes);
  assert(pins.concurrentProofBytes<=pins.joinedBytes);
  assert(pins.sharedProofBytes<=pins.operandPlacedBytes);
  assert(pins.transportColumns>=pins.transportProducts);
}
export function verifySample(sample){
  for(const key of ['weights','headers','equations','wasmSha256'])assert.deepEqual(sample[key],previous[key]);
  assert.equal(sample.worker.modelKappa,previous.worker.modelKappa);
  assert.notEqual(sample.worker.workerSha256,previous.worker.workerSha256);
  assert.deepEqual(sample.activation.prediction,previous.activation.prediction);
  assert.deepEqual(Object.keys(sample.runs).sort(),Object.keys(previous.runs).sort());
  for(const [name,expected] of Object.entries(previous.runs)){
    const run=sample.runs[name];
    verifyRun(run,expected);
    assert.equal(run.operands,expected.operands,name);
    observe(run.pins);
  }
  assert.equal(sample.runs.repeat.sourceBytes,0);
  assert(sample.runs.prefill.pins.joinedBytes>0);
}
