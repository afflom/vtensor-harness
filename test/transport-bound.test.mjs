import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transportBound} from '../tools/transport-bound.mjs';
import sample from '../prism/route-sample.json' with {type:'json'};
import report from '../prism/representation-comparison.json' with {type:'json'};

test('ideal transport retires later uses first and pins the full active gather',()=>{
  const [a,b,c]=sample.groups[0];
  const width=transportBound([[a]],Number.MAX_SAFE_INTEGER).firstBytes;
  const groups=[[a,b],[c],[a],[b]];
  assert.equal(transportBound(groups,2*width).restoreBytes,width);
  assert.equal(transportBound(groups,3*width-1).restoreBytes,1);
  assert.equal(transportBound(groups,3*width).restoreBytes,0);
  assert.throws(()=>transportBound(groups,2*width-1));
  assert.throws(()=>transportBound([[a,a]],2*width));
});

test('the routed trace distinguishes first reads from the offline restoration bound',()=>{
  assert.equal(sample.weights,report.weights);
  for(const {costs} of report.candidate.trials) {
    const bound=transportBound(sample.groups,costs.poolCapacityBytes);
    assert.equal(bound.firstBytes,costs.firstReadBytes);
    assert.equal(bound.repeatBytes,costs.withinVisitBytes);
    assert.ok(bound.restoreBytes>0 && bound.restoreBytes<=costs.withinReadBytes);
    const larger=transportBound(sample.groups,costs.graphCapacityBytes);
    assert.ok(larger.restoreBytes>0 && larger.restoreBytes<bound.restoreBytes);
  }
});
