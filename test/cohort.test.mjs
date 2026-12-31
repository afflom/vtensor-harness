import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,verify} from '../tools/cohort/verify.mjs';
const dir='prism/cohort';
const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));

test('independent workers consumed the same terminal cut and each matched fresh scores',async()=>{
  await verify(dir);
  const sample=read('branches');
  assert.equal(sample.root.visible,String(5+2));
  assert.deepEqual(sample.joined.map(row=>row.visible),[String(2+6),String(1+2)]);
  assert.equal(validate(sample,read('result').build),sample.root.fresh*sample.parallel);
});

test('handoff proof requires actual reuse, independent demand and exact private results',()=>{
  const {build}=read('result');
  for(const change of [
    sample=>sample.joined[1].input=sample.joined[0].input,
    sample=>sample.joined[0].score=sample.joined[1].score,
    sample=>sample.independent[0].score=sample.independent[1].score,
    sample=>sample.joined[1].visible=sample.joined[0].visible,
    sample=>sample.independent[0].cached=sample.root.fresh,
    sample=>sample.joined[1].fresh++,
    sample=>sample.joined[1].cached=0,
    sample=>sample.parallel--,
    sample=>sample.executableSha256=sample.modelKappa
  ]){
    const sample=read('branches');
    change(sample);
    assert.throws(()=>validate(sample,build));
  }
});
