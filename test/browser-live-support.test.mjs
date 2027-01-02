import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSupport} from '../prism/obligations/live-support.mjs';
import {verifyBounds} from '../tools/ordered/bounds.mjs';

test('a closed operand lifetime includes intervening events and aliases occupy one span',()=>{
  const schedule=[['a','b','a'],['c'],['b','a'],['d']];
  const sizes={a:8,b:3,c:4,d:10};
  const r=liveSupport(schedule,id=>sizes[id]);
  assert.equal(r.peak,15);
  assert.equal(r.when,1);
  assert.equal(r.overlapping,3);
  assert.equal(r.distinctBytes,25);
  assert.equal(liveSupport([schedule.flat()],id=>sizes[id]).peak,25);
});
test('support agrees with direct inclusive liveness on every ordering of a small domain',()=>{
  const domain=[2,5,7];
  for(let code=0;code<domain.length**4;code++){
    const events=Array.from({length:4},(_,i)=>Math.floor(code/domain.length**i)%domain.length);
    const expected=events.map((_,at)=>domain.reduce((n,size,id)=>
      n+(events.indexOf(id)<=at&&events.lastIndexOf(id)>=at?size:0),0));
    const result=liveSupport(events.map(id=>[id]),id=>domain[id]);
    assert.equal(result.peak,Math.max(...expected));
    assert.equal(result.when,expected.indexOf(result.peak));
  }
  assert.throws(()=>liveSupport([],()=>1));
  assert.throws(()=>liveSupport([[1]],()=>0));
  assert.throws(()=>liveSupport([[1],[2]],()=>Number.MAX_SAFE_INTEGER));
});
test('replay the independent live support proof against the closed browser trace',async()=>{
  assert.match(await verifyBounds('prism/ordered'),/^blake3:/);
});
