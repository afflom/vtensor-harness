import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyPins} from '../pins/sample.mjs';
import prior from '../../prism/extent-team/lifecycle.json' with {type:'json'};
import controls from '../../prism/extent-team/pairs.json' with {type:'json'};
import catalog from '../../prism/loader/catalog.json' with {type:'json'};
import historical from '../../prism/boundaries/observations.json' with {type:'json'};

export function compare(samples,binding){
  const current=identity(binding.modules),old=identity(prior.binding.modules);
  assert.notEqual(current,old);
  const order=[current,old,old,current];
  assert(samples.length&&samples.length%order.length===0);
  for(const [i,sample] of samples.entries()){
    const {traffic,binding:source}=sample;
    assert.equal(source,order[i%order.length]);
    assert.deepEqual(sample.worker,prior.worker);
    assert.deepEqual(sample.usage,prior.runs.prefill.usage);
    assert.deepEqual(sample.scores,prior.runs.prefill.scores);
    assert.equal(sample.loaderBytes,catalog.delivered);
    assert.equal(traffic.sourceRuns,catalog.frames);
    assert.equal(traffic.addressHits,source===current?catalog.frames:historical[0].next.addressHits);
    assert.equal(sample.verificationBytes,controls[0].verificationBytes+(source===current?catalog.bytes:0));
    assert.equal(sample.verifiedBytes,controls[0].verifiedBytes);
    assert.equal(sample.sourceBytes,controls[0].sourceBytes);
    for(const key of ['workers','leafReads','routingWidth','transportPeakBytes'])
      assert(sample[key]>0&&sample[key]===samples[0][key],key);
    assert(Number.isSafeInteger(traffic.identifyMicros)&&traffic.identifyMicros>0);
    assert(traffic.loadMs>0&&sample.verifyMs>0&&sample.elapsedMs>0);
    assert(traffic.loadMs+sample.verifyMs<=sample.readyMs&&sample.readyMs+sample.elapsedMs<=sample.wallMs);
    verifyPins(sample.pins);
    assert.equal(sample.pins.proofJobs,sample.leafReads);
    assert.equal(sample.pins.operandAbandonedBytes,0);
  }
  const mean=source=>{
    const rows=samples.filter(row=>row.binding===source).map(row=>({...row,...row.traffic}));
    const metrics=['identifyMicros','loadMs','readyMs','elapsedMs','wallMs'];
    return Object.fromEntries(metrics.map(k=>[k,rows.reduce((n,row)=>n+row[k],0)/rows.length]));
  };
  return {control:mean(old),candidate:mean(current)};
}
