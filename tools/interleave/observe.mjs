import assert from 'node:assert/strict';
import {verifyPins} from '../pins/sample.mjs';
import reference from '../../prism/pins/lifecycle.json' with {type:'json'};

export const movement=['first','within','cross'].flatMap(stage=>
  ['Visit','Read','Resident','Verify'].map(op=>stage+op+'Bytes'));
export const dimensions=[...movement,'localBytes','rowProofReads','transportPeakBytes','runtimePeakBytes',
  'poolCapacityBytes','operandPlaceMicros','waitMicros','poolPlanMicros','unconfirmed'];
export function verifyRun(run,control) {
  for(const key of ['usage','scores'])assert.deepEqual(run[key],control[key],key);
  assert.match(run.operands,/^blake3:[0-9a-f]{64}$/);
  verifyPins(run.pins);
  assert.equal(run.pins.operandAbandonedBytes,0);
  assert.equal(run.pins.operandReservedBytes,run.pins.operandPlacedBytes);
  assert(run.pins.proofJobs<=run.leafReads);
  if(!run.leafReads)assert.equal(run.pins.proofLanes,0);
  assert(Number.isFinite(run.elapsedMs)&&run.elapsedMs>0);
  for(const key of [...dimensions,'sourceBytes','leafReads','localMicros','hashMicros'])
    assert(Number.isSafeInteger(run[key])&&run[key]>=0,key);
  assert.equal(run.unconfirmed,0);
  for(const prefix of ['first','within','cross']){
    assert.equal(run[prefix+'VisitBytes'],run[prefix+'ReadBytes']+run[prefix+'ResidentBytes']);
    assert(run[prefix+'VerifyBytes']<=run[prefix+'ReadBytes']);
  }
  assert.equal(run.localBytes,run.firstReadBytes+run.withinReadBytes+run.crossReadBytes);
  // Indexed dispatch excludes known coordinates restored by store.resolve.
  assert.equal(run.sourceBytes,run.localBytes+run.rowProofReads+run.otherSourceBytes);
  assert(Number.isSafeInteger(run.otherSourceBytes)&&run.otherSourceBytes>=0);
}
export function verifySample(sample){
  for(const key of ['worker','weights','binding','headers','equations'])assert.deepEqual(sample[key],reference[key]);
  assert.deepEqual(sample.activation.prediction,reference.activation.prediction);
  assert.equal(sample.activation.workers,reference.activation.workers);
  assert.deepEqual(Object.keys(sample.runs).sort(),Object.keys(reference.runs).sort());
  assert.match(sample.wasmSha256,/^[0-9a-f]{64}$/);
  for(const [name,control] of Object.entries(reference.runs))verifyRun(sample.runs[name],control);
  for(const name of ['cold','prefill'])assert(sample.runs[name].pins.operandPinnedBytes>0);
  assert.equal(sample.runs.repeat.sourceBytes,0);
}
