import trial from '../prism/acquired/tiles.json' with {type:'json'};
import test from 'node:test';
import assert from 'node:assert/strict';
import {account,history,adjacent} from '../tools/acquired/observe.mjs';
import {verify} from '../tools/acquired/verify.mjs';
import sample from '../prism/acquired/diagnostic.json' with {type:'json'};
import selection from '../prism/acquired/selection.json' with {type:'json'};
import binding from '../prism/acquired/binding.json' with {type:'json'};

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
  assert(await verify('prism/acquired',true));
});

test('adjacent price evidence requires full tile coverage and an owned dictionary',()=>{
  const check=x=>adjacent(x,selection.control,selection.candidate);
  assert.deepEqual(check(trial),selection.adjacent);
  const missing=structuredClone(trial);
  missing.observations.pop();
  assert.throws(()=>check(missing));
  const invalid=structuredClone(trial);
  invalid.providers[0].grantBytes=0;
  assert.throws(()=>check(invalid));
  const drift=structuredClone(trial);
  drift.observations.at(-1).pitch++;
  assert.throws(()=>check(drift));
});
