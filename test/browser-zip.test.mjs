import test from 'node:test';
import assert from 'node:assert/strict';
import {orderedZip,bindZip} from '../prism/obligations/zip.mjs';
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {identity} from '../src/prism/intent.mjs';
import {lower} from '../tools/zip/lower.mjs';
import {derive} from '../tools/linear-use/lower.mjs';
import admission from '../prism/linear-use/emission.json' with {type:'json'};

test('the finite map prepares each coordinate once for independent ordered folds',()=>{
  const {groups}=derive().proof;
  for(let n=1;n<=groups+1;n++){
    const {producer,fold,ordinals}=orderedZip(n);
    const prepared=[];
    const build=evaluator(producer,{prepare:(w,i)=>{prepared.push(i);return w[i];}});
    const consume=evaluator(fold,{select:(xs,i)=>xs[i],step:(v,w,x)=>v+'('+w+','+x+')'});
    const weights=ordinals.map(i=>'w'+i);
    const operands=build(weights,...ordinals);
    for(const key of ['first','second']){
      const inputs=ordinals.map(i=>key+i);
      const expected=inputs.reduce((sum,x,i)=>sum+'('+weights[i]+','+x+')','');
      assert.deepEqual(consume('',inputs,...ordinals,...operands),[expected]);
    }
    assert.deepEqual(prepared,ordinals);
  }
});
test('changed order, mismatched schedules and invalid extents cannot bind',()=>{
  for(const value of [0,-1,1.25,NaN,Infinity])assert.throws(()=>orderedZip(value));
  const changed=orderedZip(2);
  changed.ordinals.reverse();
  assert.throws(()=>bindZip(changed,{}),assert.AssertionError);
  const other=orderedZip(3);
  assert.throws(()=>bindZip({...orderedZip(2),fold:other.fold},{}),assert.AssertionError);
});
test('specialization retains the admitted singleton and numerical statements',()=>{
  const {target,proof}=lower(admission);
  const previous=derive(admission);
  const suffix=text=>text.slice(text.indexOf('impl<const HIGH: bool> Encoded'));
  assert(target.includes(suffix(previous.target)));
  assert.equal(proof.target,identity(target));
  assert.equal(proof.source,previous.proof.target);
  assert.equal(proof.ordinals.length,previous.proof.groups);
  assert.equal(target.split('let mut total = s').length,proof.ordinals.length);
  assert(!target.includes('core::array::from_fn'));
  assert(!target.includes('self.groups.iter'));
  const invalid=structuredClone(admission);
  invalid.w.blake3=identity('unbound');
  assert.throws(()=>lower(invalid));
});
