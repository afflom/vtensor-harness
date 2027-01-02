import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {compose,lower} from '../tools/grid-translation/lower.mjs';
import {lower as affine} from '../tools/affine-dot/lower.mjs';
import {lower as address} from '../tools/grid-index/lower.mjs';

const old=readFileSync('tools/packed-simd.rs','utf8');
const prior=affine(),index=address();
test('only the immutable producer is vector indexed, with unchanged activation consumers',()=>{
  const {target,proof}=lower();
  assert.equal(proof.parent,prior.proof.target);
  assert.equal(identity(target),proof.target);
  assert.equal(proof.table,prior.proof.table);
  assert.equal(proof.tableBytes,prior.proof.tableBytes);
  assert.deepEqual(proof.bounds,prior.proof.bounds);
  assert.deepEqual(proof.addresses,index.proof);
  const start=s=>s.slice(s.indexOf('pub fn term('));
  assert.equal(start(target),start(prior.target));
  assert(!target.includes('VECTORS_BY_SIGN'));
  assert(!start(target).includes('as_flattened()'));
  assert.equal(target.split('TRANSLATED_WORDS.as_flattened()').length-1,
    proof.addresses.keys.length*proof.addresses.domain.words);
});

test('composition refuses incompatible domains, changed dictionaries and altered accumulation',()=>{
  const edited=(p,i=structuredClone(index))=>()=>compose(p,i,old);
  for(const k of ['banks','code','sign','words','grid','codec','span']){
    const changed=structuredClone(index);
    changed.proof.domain[k]=null;
    assert.throws(edited(prior,changed));
  }
  assert.throws(edited({...prior,packed:prior.packed+' '}));
  assert.throws(edited({...prior,target:prior.target.replace('i16x8_add','i16x8_sub')}));
  const changed=structuredClone(index);
  changed.source=changed.source.replace('self.scale * scale','self.scale + scale');
  changed.proof.target=identity(changed.source);
  assert.throws(edited(prior,changed));
  assert.throws(()=>compose(prior,index,old+' '));
});
