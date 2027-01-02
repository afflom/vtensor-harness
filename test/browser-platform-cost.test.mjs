import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {envelope,peak} from '../tools/debt/bound.mjs';
import {preflight} from '../tools/platform/review.mjs';

test('disclosed occupancy counts one source through reuse and overlaps the next gather',()=>{
  const groups=[
    {role:'expert',operands:['a'],stride:8,claims:[1],trace:[['claim',1,8],['claim',2,16],['writer',1,2],['end',1]]},
    {role:'other',trace:[['claim',3,5],['end',3],['end',2]]},
    {role:'expert',operands:['a'],stride:8,claims:[4],trace:[['claim',4,8],['end',4]]},
    {role:'expert',operands:['b'],stride:10,claims:[5],trace:[['claim',5,10],['end',5]]}];
  const plan=envelope(groups);
  assert.deepEqual(plan.fixed,[0,5,0,0]);
  assert.equal(plan.demand,26);
  assert.equal(plan.distinct,18);
  assert.deepEqual(peak(plan,false),{index:1,max:13,expert:8,other:5});
  assert.deepEqual(peak(plan,true),{index:3,max:18,expert:18,other:0});
  assert.deepEqual(peak({...plan,spans:plan.spans.toReversed()},true),peak(plan,true));
  for(const [start,end] of [[-1,0],[1,0],[0,groups.length]]){
    assert.throws(()=>peak({...plan,spans:[{bytes:1,start,end}]},true));
  }
  groups[2].stride++;
  assert.throws(()=>envelope(groups));
});
test('review distinguishes disclosed capacity from qualified execution',async()=>{
  const result=await preflight();
  assert.equal(result.offlineOnly.headroom,result.offlineOnly.peak-result.offlineOnly.overlap.max);
  assert.equal(result.trial.eligible,result.trial.failed.length===0);
  const {operations}=JSON.parse(readFileSync("prism/platform/binding.json"));
  assert.equal(result.withdrawalChecks,Object.values(operations).reduce((n,o)=>n+o.withdrawals,0));
  assert.equal(result.shell.files,JSON.parse(readFileSync('prism/shell/compiled.json')).files);
  await assert.rejects(preflight(file=>{
    const data=JSON.parse(readFileSync(file));
    if(file.endsWith('site.json'))delete data['service-worker.js'];
    return data;
  }),/site\.json/);
  await assert.rejects(preflight(file=>{
    const data=JSON.parse(readFileSync(file));
    if(file.endsWith('bounds.json'))data.headroom++;
    return data;
  }),/bounds\.json/);
});
