// The matched unit is a complete uncached request. Worker readiness,
// demand, occupancy and overlapping service intervals have separate units.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {observe} from '../ready/observe.mjs';
import {checkJoins} from './observe.mjs';
import parent from '../../prism/ready/lifecycle.json' with {type:'json'};

export function compare(rows,sample,measured=true,workload="trial"){
  const order=[sample,parent,parent,sample],target=parent.runs[workload];
  assert(rows.length>0&&rows.length%order.length===0);
  const costs=[];
  for(const [i,r] of rows.entries()){
    const version=order[i%order.length],p=r.pins;
    assert.deepEqual(r.worker,version.worker);
    assert.equal(r.binding,identity(version.binding.modules));
    assert.deepEqual(r.scores,target.scores);
    assert.deepEqual(r.usage,target.usage);
    assert.equal(r.usage.cached,0);
    assert.equal(r.workers,rows[0].workers);
    for(const key of ['verifiedBytes','loaderBytes','routingWidth','rowProofBytes','transportPeakBytes'])
      assert.equal(r[key],rows[0][key],key);
    for(const key of ['elapsedMs','readyMs','wallMs','localMicros','runtimePeakBytes','sourceBytes','transportPeakBytes'])
      assert(Number.isFinite(r[key])&&r[key]>0,key);
    assert(r.wallMs>=r.elapsedMs+r.readyMs&&r.elapsedMs*1000>=r.localMicros);
    verifyPins(p);
    observe(p);
    assert.equal(p.operandPlacedBytes,p.operandCommittedBytes);
    assert.equal(p.operandAbandonedBytes,0);
    assert.equal(p.transportColumns,target.pins.transportColumns);
    assert.equal(p.transportProducts,target.pins.transportProducts);
    if(version===sample){
      if(measured){
        checkJoins(p,r.elapsedMs);
        const observations=p.inlineJoins+p.readJoins+p.proveJoins;
        if(observations)assert(p.pricedJoins<observations);
        if(workload==='trial')assert(p.pricedJoins>0);
      }
      assert.equal(p.siblingIssuedBytes,p.siblingJoinedBytes);
      assert.equal(p.routeMacs,sample.runs[workload].pins.routeMacs);
      if(workload==='trial'){
        assert(p.siblingJoinedBytes>0);
        assert.equal(p.siblingJoinedBytes,p.joinedBytes);
      }else{
        assert.equal(workload,'prefill');
        assert.equal(p.siblingJoinedBytes,0);
        assert(p.routeMacs>p.routeCoefficients);
      }
    }else if(workload==='trial')assert.equal(p.joinedBytes,0);
    if(workload==='prefill'){
      assert.equal(r.sourceBytes,rows[0].sourceBytes);
      assert.equal(r.leafReads,rows[0].leafReads);
    }
    costs.push({candidate:version===sample,elapsedMs:r.elapsedMs,wallMs:r.wallMs,sourceBytes:r.sourceBytes,
      runtimePeakBytes:r.runtimePeakBytes,transportPeakBytes:r.transportPeakBytes,localMicros:r.localMicros});
  }
  return costs;
}
