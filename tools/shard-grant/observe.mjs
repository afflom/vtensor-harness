import assert from 'node:assert/strict';
const base=await import('../family-grant/observe.mjs');
import {derive} from './lower.mjs';

export const rank=base.rank;
export function inspect(row){
  const result=base.inspect(row);
  const {crossFileGrants,crossFileTableBytes,dictionaryBytes}=row.pins;
  for(const n of [crossFileGrants,crossFileTableBytes])assert(Number.isSafeInteger(n)&&n>=0);
  assert(crossFileGrants<=result.relatedGrants);
  assert(crossFileTableBytes<=dictionaryBytes);
  assert.equal(crossFileTableBytes>0,crossFileGrants>0);
  return {...result,crossFileGrants,crossFileTableBytes};
}
export function verifySample(sample){
  base.verifySample(sample);
  for(const row of Object.values(sample.runs))inspect(row);
  assert(sample.runs.cold.pins.crossFileGrants>0);
}
export function evaluate(sample,rows){
  verifySample(sample);
  const result=base.evaluate(sample,rows);
  for(const [task,runs] of Object.entries(rows)){
    const members=runs.filter(r=>r.worker.workerSha256===result.candidate).map(inspect);
    assert(members.every(m=>m.crossFileGrants>0));
    result.partitions[task]=members;
  }
  return result;
}
export function witness(){
  const {allow}=derive();
  const fn=Function('return '+allow)();
  let cases=0;
  for(let i=0;i<2**fn.length;i++){
    const facts=Array.from({length:fn.length},(_,j)=>!!(i&2**j));
    assert.equal(fn(...facts),facts.every(Boolean));
    cases++;
  }
  return {cases,allow,prior:base.witness()};
}
