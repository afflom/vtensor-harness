import test from 'node:test';
import assert from 'node:assert/strict';
import {account,history} from '../tools/pareto/specialize.mjs';
import {verify} from '../tools/pareto/verify.mjs';
import sample from '../prism/pareto/diagnostic.json' with {type:'json'};
import selection from '../prism/pareto/selection.json' with {type:'json'};
import binding from '../prism/pareto/binding.json' with {type:'json'};
import {linked,physical} from '../tools/pareto/account.mjs';
import rows from '../prism/pareto/rows.json' with {type:'json'};
import fresh from '../prism/pareto/prefill.json' with {type:'json'};

test('only settled observations advance the counters and replay consumes no new tile',()=>{
  const timeline=history(sample);
  assert.deepEqual(timeline,selection.history);
  const {pricing:p}=sample.runs.prefill;
  assert(p.bindings>p.publishes);
  assert(timeline.prefill.cumulative.untriedPairs>0);
  assert(timeline.prefill.cumulative.timedUs>0);
  assert(Object.values(timeline.repeat.difference).every(x=>x===0));
  assert.throws(()=>account({...p,bindings:p.publishes-1}));
  for(const program of binding.plan.programs){
    assert.throws(()=>account({...p,[program+'Starts']:p.bindings+1}));
    assert.throws(()=>account({...p,[program+'AdmissionUs']:p.admissionMicros+p.publishes*(binding.plan.programs.length+1)}));
  }
  const drift=structuredClone(sample);
  drift.runs.repeat.pricing.pending++;
  assert.throws(()=>history(drift));
});
test('complete fresh clocks decide release independently of worker service time and estimated work',async()=>{
  assert(await verify('prism/pareto',true));
});


test('linked image contains exactly the priced, authorized consumers and storage',()=>{
  const check=x=>linked(x,selection.control,selection.candidate);
  assert.deepEqual(check(rows),selection.linked);
  for(const change of [
    x=>x.observations.pop(),
    x=>x.observations[0].digest=x.observations.at(-1).digest,
    x=>x.providers[1].grantBytes=x.providers[0].grantBytes,
    x=>x.providers[1].stats=x.providers[0].stats,
    x=>x.observations[0].times[1].pop()
  ]){
    const bad=structuredClone(rows);
    change(bad);
    assert.throws(()=>check(bad));
  }
});
test('every launch conserves demand, joined reads and physical leases separately',()=>{
  assert.deepEqual(fresh.map(physical),selection.physical.prefill);
  for(const change of [
    r=>r.sourceBytes++,
    r=>r.pins.operandDrainedBytes--,
    r=>r.pins.operandShares++,
    r=>r.pins.joinedBytes--,
    r=>r.pins.operandPlacedBytes++
  ]){
    const bad=structuredClone(fresh[0]);
    change(bad);
    assert.throws(()=>physical(bad));
  }
});
