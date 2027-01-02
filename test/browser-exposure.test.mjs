import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {exposure} from '../tools/platform/exposure.mjs';

const multiply={component:'dispatch',name:'product'};
const borrow={component:'gather',name:'product'};
const profile={result:identity('fixture'),costs:{
  prompt:{total:13,dispatch:3,gather:8,other:2,components:{dispatch:{product:3},gather:{product:8}}},
  answer:{total:9,dispatch:5,gather:0,other:4,components:{dispatch:{product:5},gather:{}}}
}};

test('shared intervals count once, with acquisition separate from arithmetic',()=>{
  const pair=exposure(profile,[multiply,borrow]);
  assert.match(pair.operation,/^blake3:/);
  assert.deepEqual(pair,exposure(profile,[borrow,multiply,multiply]));
  assert.deepEqual(pair.phases,{
    prompt:{totalUs:13,coveredUs:11,otherUs:2},
    answer:{totalUs:9,coveredUs:5,otherUs:4}
  });
  assert.equal(exposure(profile,[multiply]).phases.prompt.coveredUs,3);
  assert.equal(exposure(profile,[borrow]).phases.answer.coveredUs,0);
});

test('unmeasured, overlapping or untyped exposure cannot substantiate a benefit',()=>{
  for(const effects of [[],[{...multiply,name:'missing'}],[{...multiply,component:'bytes'}],
    [{...multiply,benefit:1}]])assert.throws(()=>exposure(profile,effects));
  for(const edit of [c=>c.total--,c=>c.dispatch++,c=>c.components.dispatch.product=-1]){
    const p=structuredClone(profile);
    edit(p.costs.prompt);
    assert.throws(()=>exposure(p,[multiply]));
  }
});
