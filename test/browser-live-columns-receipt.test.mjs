import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,verify} from '../tools/live-columns/verify.mjs';
import control from '../prism/volume-grant/image-forward-control-prefill.json' with {type:'json'};
import profile from '../prism/live-columns/prefill-samples.json' with {type:'json'};
import row from '../prism/live-columns/prefill.json' with {type:'json'};

test('browser evidence binds the offline release and both numerical observations',async()=>{
  assert.match(await verify('prism/live-columns'),/^blake3:[0-9a-f]{64}$/);
});
test('lost pins, changed work or scores and missing phase evidence fail validation',()=>{
  validate(row,profile,control);
  for(const key of ['operandDrains','routeMacs','transportColumns']){
    const counters={...row.counters,[key]:row.counters[key]+1};
    assert.throws(()=>validate({...row,counters},profile,control));
  }
  assert.throws(()=>validate({...row,scores:[]},profile,control));
  assert.throws(()=>validate(row,[],control));
});
