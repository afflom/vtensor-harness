import test from 'node:test';
import assert from 'node:assert/strict';
import {publicVerify} from '../tools/column-fibres/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
import graph from '../prism/column-fibres/graph.json' with {type:'json'};
import record from '../prism/column-fibres/equivalence.json' with {type:'json'};

test('Prism binds both column support and decoder byte evidence to the verified dependency graph',()=>{
  assert.equal(publicVerify('prism/column-fibres'),record.checkpoint.checkpointKappa);
  for(const id of ['capacity','visits','comparison']){
    const changed=structuredClone(graph);
    changed.steps.find(step=>step.id===id).payloadKappa=graph.steps[0].payloadKappa;
    assert.throws(()=>check(changed,record));
  }
});
