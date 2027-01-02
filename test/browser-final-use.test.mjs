import assert from 'node:assert/strict';
import test from 'node:test';
import {finalUse,close} from '../prism/obligations/final-use.mjs';
import {scope} from '../tools/continuity-bound/consumer.mjs';

const discharge=Function('return '+finalUse().source)();
const visit=(...groups)=>scope(close(groups.map(operands=>({operands,stride:7}))),discharge).visit;
const view=payload=>({payload,physical:{offer:{pinned:true},stride:7}});

test('the release projection has only equality and representation dependencies',()=>{
  const rows=a=>a.map(operands=>({operands,stride:7}));
  const a=close(rows([[10,11,10],[12],[11,10]]));
  assert.deepEqual(a,close(rows([[4,5,4],[2],[5,4]])));
  assert.notDeepEqual(a,close(rows([[4,5,4],[2],[4,5]])));
  assert.throws(()=>close([]));
  assert.throws(()=>close([...rows([[1]]),{operands:[1],stride:9}]));
});
test('aliases, intervening consumers and distinct bindings have separate lifetimes',()=>{
  const consume=visit([1,1,2],[3],[1,2]);
  const a=view('a'),b=view('b'),c=view('c');
  assert.deepEqual(consume([a,a,b],7),[]);
  assert.deepEqual(consume([c],7),[c.physical]);
  assert.deepEqual(consume([a,b],7),[a.physical,b.physical]);
  assert.throws(()=>consume([a],7));
});
test('historical incidence does not grant a missing, replaced, aliased or expired view',()=>{
  const a=view('a'),b=view('b');
  assert.throws(()=>visit([1,2])([a,a],7));
  assert.throws(()=>visit([1,1])([a,b],7));
  assert.throws(()=>visit([1])([a],9));
  assert.throws(()=>visit([1])([],7));
  const consume=visit([1],[1]);
  consume([a],7);
  assert.throws(()=>consume([view('a')],7));
  a.physical.offer.pinned=false;
  assert.throws(()=>visit([1])([a],7));
});

import {capacity} from '../tools/continuity-bound/capacity.mjs';
test('width classes preserve exact slots across intervening smaller writes',()=>{
  const row=(id,slot,stride,trace=[])=>({role:'expert',claims:[slot],operands:[id],stride,trace});
  const rows=[row(1,1,8,[['claim',10,2,false]]),row(2,2,7),row(1,3,8),row(3,4,8,[['end',10]])];
  assert.deepEqual(capacity(rows),{
    classes:[{width:2,slots:1},{width:7,slots:1},{width:8,slots:1}],
    reserved:17,peak:17,visits:4,demand:31,distinct:23,operands:3});
  assert.equal(capacity([row(1,1,8),row(2,2,7),row(3,3,8)]).reserved,15);
  assert.throws(()=>capacity([row(1,1,8,[['end',14]])]));
});
