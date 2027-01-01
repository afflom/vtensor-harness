import fresh from '../prism/strip/prefill.json' with {type:'json'};
import lifecycle from '../prism/strip/lifecycle.json' with {type:'json'};
import test from 'node:test';
import assert from 'node:assert/strict';
import {account,continuity} from '../tools/strip/account.mjs';
import {verify} from '../tools/strip/verify.mjs';
import binding from '../prism/strip/binding.json' with {type:'json'};
import rows from '../prism/strip/rows.json' with {type:'json'};
import instructions from '../prism/strip/instructions.json' with {type:'json'};
import selection from '../prism/strip/selection.json' with {type:'json'};

test('linked operand views cover all admitted shapes, complete strips and tails',()=>{
  const {control,candidate,scores,times}=account(binding,rows,instructions);
  assert.deepEqual({scores,times},selection.linked);
  assert.equal(candidate,selection.candidate);
  assert.equal(control,selection.control);
  const missing={...rows,observations:rows.observations.slice(1)};
  assert.throws(()=>account(binding,missing,instructions));
  const changed=structuredClone(instructions);
  changed.at(-1).copies++;
  assert.throws(()=>account(binding,rows,changed));
  assert.throws(()=>account({...binding,order:binding.order.toReversed()},rows,instructions));
});
test('request clocks decide the selected image with bytes, occupancy and work reported separately',async()=>{
  for(const {candidate,control} of Object.values(selection.costs)){
    assert.equal(candidate.macs,control.macs);
    for(const r of [candidate,control])assert.equal(r.firstBytes+r.repeatedBytes+r.otherBytes,r.readerBytes);
  }
  assert(await verify('prism/strip',true));
});

test('a change in occupancy is credited only to matching operand and outcome evidence',()=>{
  const r=lifecycle.runs.prefill;
  assert.deepEqual(continuity(fresh,r),selection.continuity);
  assert.throws(()=>continuity(fresh,{...r,operands:lifecycle.runs.cold.operands}));
  assert.throws(()=>continuity(fresh,{...r,crossResidentBytes:r.crossResidentBytes+1}));
  assert.throws(()=>continuity(fresh,{...r,scores:[]}));
});
