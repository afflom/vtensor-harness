import test from 'node:test';
import assert from 'node:assert/strict';
import {assess} from '../tools/scaled/verify.mjs';
import {verify,verifyImage,plan} from '../tools/grid-index/verify.mjs';
import {exposure,execution} from '../tools/grid-index/meter.mjs';
import image from '../prism/grid-index/image.json' with {type:'json'};
import ops from '../prism/grid-index/instructions.json' with {type:'json'};
import rows from '../prism/grid-index/rows.json' with {type:'json'};
import sample from '../prism/grid-index/exposure.json' with {type:'json'};
import prefill from '../prism/grid-index/prefill.json' with {type:'json'};
import generation from '../prism/grid-index/generation.json' with {type:'json'};
const root='prism/grid-index';

test('the linked comparison keeps all widths, arithmetic instructions and fresh launch orders',()=>{
  verifyImage(image,ops);
  const corrupted=structuredClone(ops);
  corrupted.candidate.prism_compact_s['i32x4.dot_i16x8_s']++;
  assert.throws(()=>verifyImage(image,corrupted));
  assert.throws(()=>verifyImage({...image,addresses:image.addresses-1},ops));
  assert.throws(()=>assess({...rows,observations:rows.observations.slice(1)},{prefill,generation}));
  assert.throws(()=>assess(rows,{generation,prefill:prefill.slice(1)}));
  const {selection}=plan(root);
  assert.equal(selection.promote,selection.independent.promote&&selection.combined.promote);
  assert.equal(selection.selected,selection.promote?selection.candidate:selection.control);
  for(const [name,first] of Object.entries(selection.initial.costs)){
    assert.deepEqual(selection.combined.costs[name],[...first,...selection.independent.costs[name]]);
  }
  assert(selection.combined.strata.every(s=>s.prices.length>0));
  const demand=Object.values(exposure(sample));
  assert.equal(demand.reduce((n,x)=>n+x.products,0),prefill[0].pins.routeMacs);
  const work=execution(sample);
  assert.equal(work.physical,demand.reduce((n,x)=>n+x.coefficients,0));
  assert.equal(work.extraCoordinates,work.physical-sample.pins.routeCoefficients);
  assert.equal(work.pricedProducts,sample.support.s_calibration_products+sample.support.xxs_calibration_products);
  assert.equal(work.executedProducts,work.pricedProducts*work.evaluations+
    demand.reduce((n,x)=>n+x.products,0)-work.pricedProducts);
  for(const {module} of [...prefill,...generation])assert.notEqual(module,sample.module);
});
test('Console binds the signed coordinate plan, both browser images and the separate observation',()=>{
  assert(verify(root));
});
