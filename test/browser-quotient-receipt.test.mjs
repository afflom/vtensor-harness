import test from 'node:test';
import assert from 'node:assert/strict';
import {verify,reconcile} from '../tools/quotient/verify.mjs';
import {derive} from '../tools/quotient/lower.mjs';
import sample from '../prism/quotient/prefill.json' with {type:'json'};
import terms from '../prism/quotient/terms.json' with {type:'json'};
const {domain}=derive().plan;
test('before-gather demand agrees with the ordered route and every checked row',()=>{
  assert.deepEqual(reconcile(sample,domain),terms);
  for(const key of ['columns','blocks','terms','checkedRows','experts']){
    const changed=structuredClone(sample);
    changed.support[key]++;
    assert.throws(()=>reconcile(changed,domain));
  }
  for(const patch of [{classes:sample.support.nonzero+1},{units:sample.support.blocks+1},
    {empty:sample.support.blocks},{nonzero:-1}]){
    assert.throws(()=>reconcile({...sample,support:{...sample.support,...patch}},domain));
  }
  for(const patch of [{scores:[]},{operands:'blake3:'+'0'.repeat(64)}])
    assert.throws(()=>reconcile({...sample,...patch},domain));
});
test('Console binds the execution witness to the compiler, inputs and reference',()=>{
  assert(verify('prism/quotient'));
});

import {witnesses,disclosure} from '../tools/quotient/support.mjs';
test('both dictionaries separate every coordinate before coefficient reads',()=>{
  const {indexed,explicit,demandedBlocks}=disclosure(sample,domain);
  for(const basis of [indexed,explicit]){
    assert.equal(basis.length,Uint32Array.BYTES_PER_ELEMENT);
    assert(basis.every(({prior,id,delta},axis)=>prior!==id&&delta!==0&&axis===basis[axis].axis));
  }
  assert.equal(demandedBlocks*domain.width,sample.pins.routeCoefficients);
  assert.throws(()=>witnesses(Uint8Array.of(1,1,2,2),2),/isolated/);
  assert.throws(()=>disclosure({...sample,support:{...sample.support,empty:1}},domain),/union/);
  assert.throws(()=>disclosure({...sample,firstReadBytes:sample.firstReadBytes-1},domain));
});
