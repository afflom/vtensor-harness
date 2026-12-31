import test from 'node:test';
import assert from 'node:assert/strict';
import {rowAccess} from '../src/prism/row-access.mjs';
import {successorOf} from '../src/prism/row-successor.mjs';
import {chainHead} from '../src/prism/row-chain.mjs';
const operands={head:{key:'binding'}};
const current={frontier:'prior',owner:'reader',tokens:[1],operands};
function branch(prompt,key,units=1,owner=current.owner,context=operands){
  return {request:{prompt},key,owner,job:{units,operands:context}};
}
const pick=(wave,prior=current)=>chainHead(wave,prior,successorOf);
function queue(...items){
  const wave=rowAccess();
  for(const item of items)wave.add(item);
  return wave;
}
test('a closed set of nested reads advances the live state along the selected path',()=>{
  const last=branch([1,2,3,4,5],'leaf',5);
  const middle=branch([1,2,3],'middle');
  const short=branch([1,2],'short');
  const other=branch([1,4],'branch');
  const exact=branch([1],'prior');
  for(const order of [[middle,short],[short,middle]]){
    const wave=queue(last,other,...order,exact);
    let live=current;
    for(const item of [exact,short,middle,last]){
      assert.equal(pick(wave,live),item);
      wave.remove(item);
      live={...live,tokens:item.request.prompt,frontier:item.key};
    }
    assert.equal(pick(wave,live),other);
  }
});
test('a shorter token count cannot establish a numerical dependency',()=>{
  const child=branch([1,2,3],'leaf');
  const invalid=[
    branch([1,2],'writer',2),branch([1,2],'reader',1,'unrelated'),
    branch([1,2],'other',1,'reader',{head:{key:'wrong template'}}),
    branch([1,2],undefined),branch([1,3],'sibling'),branch([1,null],'invalid'),
    branch([2],'rewind'),branch('12','chat')
  ];
  const wave=queue(child,...invalid);
  assert.equal(pick(wave),child);
  const reader=branch([1,2],'writer');
  wave.add(reader);
  assert.equal(pick(wave),reader);
  assert.equal(pick(wave,{...current,frontier:undefined}),child);
  wave.remove(reader);
  assert.equal(pick(wave),child);
  assert.equal(pick(queue()),undefined);
});

test('the published chain binds each observed grant and the scores of its distinct successor',async()=>{
  const {readFileSync}=await import('node:fs');
  const {validate,verify}=await import('../tools/chain/verify.mjs');
  const dir='prism/chain';
  await verify(dir);
  const {coding}=JSON.parse(readFileSync(dir+'/trials.json'));
  const hosts=coding.slice(0,2).map(row=>row.host);
  for(const change of [
    r=>r.rows[1].usage.prefill++,r=>r.rows[2].usage.cached--,
    r=>r.rows[1].scores=r.rows[2].scores,
    r=>r.rows[1].unconfirmed++,r=>r.order.reverse(),
    r=>r.rows[1].providerKappa+='!',r=>r.rows[1].throughMs=0
  ]){
    const evidence=structuredClone(coding);
    change(evidence[1]);
    assert.throws(()=>validate(evidence,hosts));
  }
});
