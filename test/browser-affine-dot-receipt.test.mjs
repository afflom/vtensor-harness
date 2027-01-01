import assert from 'node:assert/strict';
import test from 'node:test';
import {publicVerify} from '../tools/affine-dot/verify.mjs';
import {price} from '../tools/affine-dot/prices.mjs';
import {validate} from '../tools/visit-price/receipt.mjs';
import {check} from '../tools/qualify-flows.mjs';
import {identity} from '../src/prism/intent.mjs';
import record from '../prism/affine-dot/equivalence.json' with {type:'json'};
import graph from '../prism/affine-dot/graph.json' with {type:'json'};
import prices from '../prism/affine-dot/prices.json' with {type:'json'};

test('published browser prices independently recover the sealed release decision',()=>{
  assert.equal(publicVerify('prism/affine-dot'),record.checkpoint.checkpointKappa);
  const changed=structuredClone(graph);
  const delivery=changed.steps.find(s=>s.id==='delivery');
  const copy=structuredClone(prices);
  const first=copy.independent.prefill[0];
  first.sourceBytes++;
  assert.equal(price(copy).selected,price(prices).selected);
  delivery.payloadKappa=identity({prices:copy,...price(copy)});
  assert.throws(()=>check(validate(changed),record));
  delete first.routeCoefficients;
  assert.throws(()=>price(copy));
});
test('launch reuse and unauthorized module substitutions invalidate the price comparison',()=>{
  const copy=structuredClone(prices);
  const trial=copy.independent.generation[0];
  trial.module='unknown';
  assert.throws(()=>price(copy));
  copy.independent.generation[0]=copy.initial.generation[0];
  assert.throws(()=>price(copy),/Repeated launch/);
});
