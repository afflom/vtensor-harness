import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flowAddress,inspectFlows} from '../tools/flow-integrity.mjs';
import proof from '../prism/continuity-flow.json' with {type:'json'};
const {checkpoint}=proof;

test('local flow addresses bind complete checkpoint bodies independently of key order',()=>{
  const reports=inspectFlows();
  assert.ok(reports.some(r=>r.name==='continuity-flow.json'&&r.address===checkpoint.checkpointKappa));
  assert.equal(flowAddress(Object.fromEntries(Object.entries(checkpoint).reverse())),checkpoint.checkpointKappa);
  for(const change of [c=>c.steps.reverse(),c=>c.steps[0].attempts++,c=>c.steps[1].requires.pop(),
    c=>c.emissionReceipt.outputBlake3=c.steps[0].payloadKappa,c=>delete c.emissionReceipt,
    c=>c.emissionReceipt.specVersion='unknown',c=>c.unbound=true]){
    const copy=structuredClone(checkpoint);
    change(copy);
    assert.throws(()=>flowAddress(copy),/Inconsistent flow/);
  }
});
