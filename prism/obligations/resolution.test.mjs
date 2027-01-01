import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proofProgram,resolveProofs} from './resolution.mjs';

test('new, replaced and withdrawn proof premises change only their dependent terms',()=>{
  const rows=[null,null,[0],[1],[2,3],[4,5],[5],[]].map((deps,i)=>({
    claim:String(i),law:deps===null?null:'law',deps,seed:null
  }));
  const specialize=proofProgram(rows);
  function check(evidence,count){
    const {plan,evaluated}=specialize(new Map(Object.entries(evidence)));
    assert.equal(evaluated,count);
    assert.deepEqual(plan,resolveProofs(rows.map(r=>({...r,seed:evidence[r.claim]??null}))));
    return plan;
  }
  const initial=check({},6);
  const left=check({0:'a'},3);
  assert.deepEqual(left.residual,[1,3,4,5,6]);
  left.terms.fill('foreign');
  left.order.reverse();
  const both=check({0:'a',1:'b'},3);
  assert.deepEqual(both.residual,[5,6]);
  const changed=check({0:'new',1:'b'},3);
  assert.notEqual(changed.terms[4],both.terms[4]);
  assert.equal(changed.terms[3],both.terms[3]);
  assert.throws(()=>specialize(new Map([['2','forged']])));
  assert.throws(()=>specialize(new Map([['foreign','stale']])));
  check({0:'new',1:'b'},0);
  assert.deepEqual(check({},5),initial);
});

test('the graph rejects ambiguous producers, bad references and unauthorized seeds',()=>{
  const row={claim:'x',law:null,seed:null,deps:null};
  assert.throws(()=>resolveProofs([row,row]));
  assert.throws(()=>resolveProofs([{...row,law:'rule',deps:[1]}]));
  assert.throws(()=>resolveProofs([{...row,law:'rule',deps:[],seed:'override'}]));
  assert.throws(()=>resolveProofs([{...row,law:'rule',deps:null}]));
  assert.deepEqual(resolveProofs([]).residual,[]);
});
