import assert from 'node:assert/strict';
import test from 'node:test';
import {verify} from '../tools/critical/verify.mjs';
import {partition} from '../tools/critical/check.mjs';
import {audit,evaluate} from '../tools/critical/observe.mjs';
import control from '../prism/critical/control.json' with {type:'json'};
import candidate from '../prism/critical/candidate.json' with {type:'json'};
import prefill from '../prism/critical/prefill.json' with {type:'json'};
import generation from '../prism/critical/generation.json' with {type:'json'};
import lifecycle from '../prism/critical/lifecycle.json' with {type:'json'};
import selection from '../prism/critical/selection.json' with {type:'json'};

test('terminal intervals partition once per nonempty group and do not count peer service twice',()=>{
  for(const [i,r] of control.entries()){
    const before=partition(r.costs,'control');
    const after=partition(candidate[i].costs,'candidate');
    assert.equal(before.duplicateViews,r.costs.joinedLeaves);
    assert.equal(after.duplicateViews,0);
    assert.throws(()=>partition({...r.costs,lastReadUs:r.costs.lastReadUs+before.groups*2+1},'control'));
    assert.throws(()=>partition({...r.costs,joinedLeaves:r.costs.joinedLeaves+1},'control'));
  }
});

test('reader telemetry conserves both views and bytes, including exact replay',()=>{
  assert.equal(lifecycle.runs.repeat.pins.openedViews,0);
  const r=lifecycle.runs.prefill;
  audit(r);
  for(const key of ['requestedViews','openedViews','openedBytes']){
    assert.throws(()=>audit({...r,pins:{...r.pins,[key]:r.pins[key]+1}}));
  }
});

test('the complete release gate retains each measured workload and both orders',()=>{
  assert.deepEqual(evaluate(lifecycle,{prefill,generation}),selection);
  assert.throws(()=>evaluate(lifecycle,{prefill:prefill.slice(1),generation}));
  const moved=structuredClone(prefill);
  moved[0].pins.routeMacs++;
  assert.throws(()=>evaluate(lifecycle,{prefill:moved,generation}));
});

test('Prism verifies the release decision and the previously selected Pages image',async()=>{
  assert(await verify('prism/critical'));
});
