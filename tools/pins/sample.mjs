import assert from 'node:assert/strict';
import reference from '../../prism/segments/lifecycle.json' with {type:'json'};
import {fields} from './telemetry.mjs';
export function verifySample(sample){
  for(const key of ['weights','equations','headers','wasmSha256'])
    assert.deepEqual(sample[key],reference[key]);
  assert.equal(sample.worker.modelKappa,reference.worker.modelKappa);
  assert.notEqual(sample.worker.workerSha256,reference.worker.workerSha256);
  assert.deepEqual(sample.activation.prediction,reference.activation.prediction);
  assert.deepEqual(Object.keys(sample.runs).sort(),Object.keys(reference.runs).sort());
  for(const [name,control] of Object.entries(reference.runs)){
    const run=sample.runs[name];
    for(const key of ['usage','scores','viewDerivations'])assert.deepEqual(run[key],control[key],name+' '+key);
    assert(run.elapsedMs>0&&Number.isSafeInteger(run.sourceBytes)&&run.sourceBytes>=0);
    verifyPins(run.pins);
  }
  for(const name of ['cold','prefill'])assert(sample.runs[name].pins.operandPinnedBytes>0);
  assert.equal(sample.runs.repeat.sourceBytes,0);
}

export function verifyPins(p){
    for(const k of Object.values(fields))assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
    assert.equal(p.operandPins,p.operandDrains);
    assert.equal(p.operandPinnedBytes,p.operandDrainedBytes);
    assert.equal(p.operandAcquires,p.operandPins+p.operandShares);
    assert(p.operandPrepares<=p.operandRequests&&p.operandRequests<=p.operandAcquires);
}
