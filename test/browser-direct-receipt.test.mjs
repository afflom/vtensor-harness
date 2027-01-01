import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,sensitivity} from '../tools/direct/observe.mjs';
import {verify} from '../tools/direct/verify.mjs';
import sample from '../prism/direct/lifecycle.json' with {type:'json'};
import generation from '../prism/direct/generation.json' with {type:'json'};
import prefill from '../prism/direct/prefill.json' with {type:'json'};
import selection from '../prism/direct/selection.json' with {type:'json'};

test('only matched complete requests price direct placement',()=>{
  assert.deepEqual(evaluate(sample,{generation,prefill}),selection);
  for(const rows of [prefill,generation]){
    const report=sensitivity(rows,selection.candidate);
    assert.deepEqual(report.pairs.map(p=>p.first),[true,false,false,true]);
    assert.throws(()=>sensitivity(rows.slice(1),selection.candidate));
  }
  for(const change of [
    row=>row.scores.pop(),row=>row.pins.routeMacs++,row=>row.pins.operandPlacedBytes++,
    row=>delete row.pins.directIssuedBytes,row=>row.pins.directJoinMicros=-1,
    row=>row.pins.directAcceptedBytes++,row=>row.pins.directReadyJobs=row.pins.directIssuedJobs+1,
    row=>row.pins.directRevokedBytes++,row=>row.pins.directJoinMicros=Math.ceil(row.wallMs*1000)
  ]){
    const modified=structuredClone(prefill);
    change(modified[0]);
    assert.throws(()=>evaluate(sample,{generation,prefill:modified}));
  }
  const adjusted=structuredClone(prefill);
  // Individual readiness counters never replace measured request clocks.
  adjusted[0].pins.directReadyJobs--;
  const result=evaluate(sample,{generation,prefill:adjusted});
  assert.deepEqual(result.observations,selection.observations);
  assert.notDeepEqual(result.costs,selection.costs);
});
test('browser direct measurements and selected assets reproduce the Console receipt',async()=>{
  assert(await verify('prism/direct',true));
});
