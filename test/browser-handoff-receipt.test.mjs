import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,sensitivity} from '../tools/handoff/observe.mjs';
import {verify} from '../tools/handoff/verify.mjs';
import sample from '../prism/handoff/lifecycle.json' with {type:'json'};
import generation from '../prism/handoff/generation.json' with {type:'json'};
import prefill from '../prism/handoff/prefill.json' with {type:'json'};
import selection from '../prism/handoff/selection.json' with {type:'json'};

test('only matched complete requests price an exclusive handoff',()=>{
  assert.deepEqual(evaluate(sample,{generation,prefill}),selection);
  for(const rows of [prefill,generation]){
    const report=sensitivity(rows,selection.candidate);
    assert.deepEqual(report.pairs.map(p=>p.first),[true,false,false,true]);
    assert.throws(()=>sensitivity(rows.slice(1),selection.candidate));
  }
  for(const change of [
    row=>row.scores.pop(),row=>row.pins.routeMacs++,row=>row.pins.operandPlacedBytes++,
    row=>delete row.pins.workerReadMicros,row=>row.pins.workerRoundTripMicros=-1
  ]){
    const modified=structuredClone(prefill);
    change(modified[0]);
    assert.throws(()=>evaluate(sample,{generation,prefill:modified}));
  }
  const longer=structuredClone(prefill);
  // Worker service can overlap other tasks. Its sum is not a wall clock.
  longer[0].pins.workerRoundTripMicros*=2;
  const result=evaluate(sample,{generation,prefill:longer});
  assert.deepEqual(result.observations,selection.observations);
  assert.notDeepEqual(result.costs,selection.costs);
});
test('browser handoff measurements and selected assets reproduce the Console receipt',async()=>{
  assert(await verify('prism/handoff',true));
});
