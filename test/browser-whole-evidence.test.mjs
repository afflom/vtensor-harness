import assert from 'node:assert/strict';
import test from 'node:test';
import {evidence,agree} from '../tools/whole/evidence.mjs';
import {read} from '../tools/headers/verify.mjs';

const dir='prism/whole';
test('the placement, both launch orders and numerical agreement replay through Prism',async()=>{
  assert.match(await evidence(dir),/^blake3:[a-f0-9]{64}$/);
});
test('a matching answer cannot discharge unresolved work or a failed numerical comparison',()=>{
  const trial=read(dir,'prefill'),runs=read(dir,'lifecycle');
  agree(trial,runs);
  const counter=(k,v)=>({...trial,counters:{...trial.counters,[k]:v}});
  for(const change of [counter('operandPins',trial.counters.operandPins+1),counter('routeMacs',0),
    counter('poolPeakBytes',trial.counters.poolCapacityBytes+1),{...trial,scores:[]},
    {...trial,unconfirmed:1},{...trial,sourceBytes:0},{...trial,verifiedBytes:0,verificationBytes:-1}])
    assert.throws(()=>agree(change,runs));
  assert.throws(()=>agree(trial,{...runs,repeat:{...runs.repeat,sourceBytes:1}}));
});
