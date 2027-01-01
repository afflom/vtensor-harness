import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyPins} from '../pins/sample.mjs';
import parent from '../../prism/interleave/lifecycle.json' with {type:'json'};
import orders from '../../prism/interleave/orders.json' with {type:'json'};

export function compare(pairs,binding,verified){
  const old=identity(parent.binding.modules),next=identity(binding.modules);
  assert.notEqual(next,old);
  const order=[next,old,old,next];
  assert(pairs.length&&pairs.length%order.length===0);
  for(const [i,row] of pairs.entries()){
    assert.equal(row.binding,order[i%order.length]);
    assert.deepEqual(row.worker,parent.worker);
    assert.deepEqual(row.usage,parent.runs.prefill.usage);
    assert.deepEqual(row.scores,parent.runs.prefill.scores);
    assert.equal(row.verifiedBytes,verified);
    assert.equal(row.sourceBytes,orders[0].firstReadBytes+row.rowProofReads);
    for(const key of ['loaderBytes','sourceBytes','workers','routingWidth','verificationBytes','leafReads'])
      assert(row[key]>0&&row[key]===pairs[0][key],key);
    for(const key of ['verifyMs','readyMs','elapsedMs','wallMs'])
      assert(Number.isFinite(row[key])&&row[key]>0,key);
    assert(row.verifyMs<=row.readyMs&&row.readyMs+row.elapsedMs<=row.wallMs);
    verifyPins(row.pins);
    assert.equal(row.pins.proofJobs,row.leafReads);
  }
  function summarize(key){
    const rows=pairs.filter(row=>row.binding===key);
    return Object.fromEntries(['verifyMs','readyMs','elapsedMs','wallMs'].map(k=>
      [k,rows.reduce((s,r)=>s+r[k],0)/rows.length]));
  }
  return {control:summarize(old),candidate:summarize(next)};
}
