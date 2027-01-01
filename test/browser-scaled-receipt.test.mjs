import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,verify} from '../tools/scaled/verify.mjs';
import rows from '../prism/scaled/rows.json' with {type:'json'};
import prefill from '../prism/scaled/prefill.json' with {type:'json'};
import generation from '../prism/scaled/generation.json' with {type:'json'};
import choice from '../prism/scaled/selection.json' with {type:'json'};

test('the browser comparison preserves every geometry and prices both request clocks',()=>{
  assert.deepEqual(assess(rows,{prefill,generation}),choice);
  assert.equal(choice.promote,!choice.regressions.length&&choice.observations.some(x=>x.candidate<x.control));
  const partial=structuredClone(rows);
  partial.observations.pop();
  assert.throws(()=>assess(partial,{prefill,generation}));
  const changed=structuredClone(generation);
  changed[0].operands=prefill[0].operands;
  assert.throws(()=>assess(rows,{prefill,generation:changed}));
  assert.throws(()=>assess(rows,{prefill:prefill.toReversed().slice(1),generation}));
});

test('the Console receipt binds the tested browser arithmetic and both fresh workloads',async()=>{
  assert(await verify('prism/scaled'));
});
