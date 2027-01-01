import test from 'node:test';
import assert from 'node:assert/strict';
import {account,evaluate,sensitivity} from '../tools/leaf-join/observe.mjs';
import {verify} from '../tools/leaf-join/verify.mjs';
import sample from '../prism/leaf-join/lifecycle.json' with {type:'json'};
import generation from '../prism/leaf-join/generation.json' with {type:'json'};
import prefill from '../prism/leaf-join/prefill.json' with {type:'json'};
import selection from '../prism/leaf-join/selection.json' with {type:'json'};

test('only matched complete requests price independent leaf joins',()=>{
  assert.deepEqual(evaluate(sample,{generation,prefill}),selection);
  for(const rows of [prefill,generation]){
    const report=sensitivity(rows,selection.candidate);
    assert.deepEqual(report.pairs.map(p=>p.first),[true,false,false,true]);
    assert.throws(()=>sensitivity(rows.slice(1),selection.candidate));
  }
  for(const change of [
    row=>row.scores.pop(),row=>row.pins.routeMacs++,row=>row.pins.operandPlacedBytes++,
    row=>delete row.pins.directIssuedBytes,row=>row.pins.directJoinMicros=-1,
    row=>row.pins.currentJobs++,row=>row.pins.currentBytes++,row=>row.pins.directAcceptedBytes++,row=>row.pins.directReadyJobs=row.pins.directIssuedJobs+1,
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
test('browser leaf joins and selected assets reproduce the Console receipt',async()=>{
  assert(await verify('prism/leaf-join',true));
});
test('independent latency partitions reconstruct both release clocks',()=>{
  for(const row of prefill.concat(generation)){
    const {outsideInferenceMs,throughLastPayloadMs,remainingMs}=account(row);
    assert.equal(remainingMs,row.elapsedMs-throughLastPayloadMs);
    assert.equal(row.wallMs-row.elapsedMs,outsideInferenceMs);
    const edited=structuredClone(row);
    edited.pins.operandPlaceMicros+=row.pins.transportLeadMicros;
    assert.deepEqual(account(edited),account(row));
    edited.pins.transportWaitMicros=Math.ceil(row.wallMs*1000);
    assert.throws(()=>account(edited));
  }
});
