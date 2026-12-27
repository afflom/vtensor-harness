import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import flow from '../prism/contribution-flow.json' with {type:'json'};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import route from '../prism/consequences.json' with {type:'json'};
import graph from '../prism/harness-model.json' with {type:'json'};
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

test('the disclosed route resolves each signed vector once across both projections',()=>{
  assert.equal(route.weights,sample.weights);
  assert.equal(route.modelKappa,graph.modelKappa);
  assert.equal(route.indices.length,report.routed.width);
  assert.equal(new Set(route.indices).size,route.indices.length);
  assert.equal(route.operands[0].replace('.ffn_gate_', '.ffn_up_'),route.operands[1]);
  assert.equal(route.publicationBytes,route.stride*route.indices.length);
  assert.equal(route.disclosedVectorBuilds,route.distinctVectors);
  assert.equal(route.blockVectorBuilds,route.disclosedVectorBuilds);
  assert.equal(route.blockPairBuilds,route.disclosedPairBuilds);
  assert.ok(route.blockStorageBytes<route.disclosedMapCapacityBytesExcludingOverhead);
  assert.equal(route.selectedTraversal,
    route.blockExecutionNs+route.blockPlanningNs<route.directExecutionNs?'Activation':'Rows');
  assert.equal(kappa(readFileSync('prism/products/disclosed.rs')),route.program);
  const {checkpoint,verification}=flow;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  const steps=new Map(checkpoint.steps.map(s=>[s.id,s]));
  assert.equal(steps.get('selection').payloadKappa,kappa(readFileSync('prism/route-sample.json')));
  assert.equal(steps.get('traversal').payloadKappa,route.program);
  assert.equal(steps.get('basis').payloadKappa,graph.facets.desiredState.execution.rowProgram.grid);
  assert.equal(steps.get('release').payloadKappa,kappa(readFileSync('prism/consequences.json')));
  assert.deepEqual(steps.get('release').requires,['gate-fold','up-fold']);
  for(const leg of ['gate','up']){
    assert.deepEqual(steps.get(leg).requires,['selection']);
    assert.equal(steps.get(leg).payloadKappa,sample.weights);
    assert.ok(steps.get(leg+'-fold').requires.includes('vector'));
  }
  assert.ok(route.disclosedPairBuilds>0 && route.disclosedPairBuilds<=route.pairBuilds);
  assert.ok(route.disclosedLiveValuePeakBytes>0 && route.rowsMatched>0);
  assert.ok(route.vectorHits>0 && route.pairHits>0);
  assert.equal(route.pairBuilds+route.pairHits,2*route.vectorBuilds);
});
