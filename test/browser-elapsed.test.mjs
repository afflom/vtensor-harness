import test from 'node:test';
import assert from 'node:assert/strict';
import {elapsed} from '../prism/obligations/elapsed.mjs';
import {account,graphs,partition} from '../tools/graph-cost/account.mjs';
import {program} from '../tools/graph-cost/lower.mjs';

test('nested waits leave exclusive owner spans and preserve the original clock',()=>{
  const a=elapsed({whole:{dispatch:{gather:{read:{}}},join:{}}});
  assert.deepEqual(a.partition({whole:31,dispatch:20,gather:12,read:9,join:8}),
    {whole:3,dispatch:8,gather:3,read:9,join:8});
  assert.equal(a.plan.key,elapsed({time:{service:{transport:{io:{}}},blocked:{}}}).plan.key);
  for(const record of [{read:13},{whole:27},{join:-1},{read:undefined},{read:3.5},{bytes:9}])
    assert.throws(()=>a.partition({whole:31,dispatch:20,gather:12,read:9,join:8,...record}));
  assert.throws(()=>elapsed({a:{a:{}}}));
  assert.throws(()=>elapsed({}));
});

function example(){
  const events=[
    ['PRISM_COST','MUL_MAT_ID','-',1,0,19,3,13,2,81,0],
    ['PRISM_COST','MUL_MAT','q4_K',2,0,11,0,0,1,24,8],
    ['PRISM_COST','RMS_NORM','-',1,1,1,0,0,0,0,0],
    ['PRISM_END',7,5,36,2048]
  ].map(r=>r.map(String));
  const row={task:'stream',counters:{routeMacs:162},elapsedMs:1};
  return {row,first:81,events:[...events,...structuredClone(events)]};
}
test('resolve first content by ordered work, with fused nodes and terminal joins accounted once',()=>{
  const e=example(),a=account(e);
  assert.deepEqual(a.before,a.after);
  assert.equal(a.before.other,2);
  assert.equal(a.before.gather,13);
  assert.equal(a.before.join,3);
  assert.equal(a.before.dispatch,18);
  assert.equal(a.before.dense,24);
  assert.equal(a.before.denseCoefficients,8);
  assert.equal(partition(graphs(e.events)).total,72);
  for(const first of [0,undefined,12,162])assert.throws(()=>account({...e,first}));
  assert.throws(()=>account({...e,events:[...e.events.slice(0,4),['PRISM_END','0','0','0','2048'],...e.events.slice(4)]}));
});
test('reject missing, duplicate, overlapping, forged or inconsistent dispatch records',()=>{
  for(const change of [
    e=>e.events.pop(),e=>e.events.shift(),e=>e.events.splice(1,0,e.events[0]),
    e=>e.events[0][7]='20',e=>e.events[1][8]='-1',e=>e.events[3][3]='33',
    e=>e.events[1][10]='25',e=>e.events[2][4]='0',e=>e.events[4][9]='82',
    e=>e.events[3][4]='256',e=>e.events[0][5]='NaN',e=>e.row.elapsedMs=0
  ]){
    const e=example();change(e);
    assert.throws(()=>account(e),undefined,String(change));
  }
  assert.throws(()=>program('unknown graph loop'));
});
