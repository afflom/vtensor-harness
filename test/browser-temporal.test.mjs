import test from 'node:test';
import assert from 'node:assert/strict';
import {capacity} from '../tools/continuity-bound/capacity.mjs';
import {retained} from '../tools/continuity-bound/evidence.mjs';

test('changing placement invalidates only retirements conditional on the prior displacement',()=>{
  const demand=end=>[
    {role:'expert',operands:[1],claims:[1],stride:17,trace:[['claim',2,5],...end,['end',2]]},
    {role:'expert',operands:[3],claims:[3],stride:17,trace:[['claim',4,5]]}];
  const original=demand([['retire',2]]);
  assert.equal(capacity(original).reserved,22);
  assert.equal(retained(original).reserved,27);
  assert.deepEqual(retained(demand([])),capacity(demand([])));
});

test('unrelated ends still release capacity when prior placements had victims',()=>{
  const rows=[
    {role:'expert',operands:[1],claims:[1],stride:5,trace:[['claim',2,4],['claim',3,4],['retire',2],['end',2],['end',3]]},
    {role:'expert',operands:[2],claims:[4],stride:5,trace:[['claim',5,4],['claim',6,4]]}];
  assert.equal(capacity(rows).reserved,13);
  assert.equal(retained(rows).reserved,17);
});
