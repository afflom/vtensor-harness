import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {inspect} from '../tools/debt/events.mjs';
import {price} from '../tools/debt/price.mjs';
import {reentry,recovery} from '../prism/obligations/reentry.mjs';

const resolve=program=>Function('return '+program.source)();
test('ambiguous concurrent intervals supply no warm prices or negative evidence',()=>{
  const add=resolve(recovery());
  for(const n of [1,2,7,11]){
    let state=[0,0];
    for(let v=n;v>0;v--)assert.deepEqual(add(...state,124,135,n,v),state);
    state=add(...state,2,10,n,0);
    assert.deepEqual(state,[12,n]);
    assert.deepEqual(add(...state,10,20,0,0),state);
    assert.deepEqual(add(...state,10,20,n,0),[42,2*n]);
  }
});
test('one re-entry can execute directly or republish, preserving the cost of the original service',()=>{
  const loss=resolve(reentry());
  for(const reload of [0,10])for(const direct of [1,30])for(const first of [2,40])for(const borrow of [0,4,60]){
    const alternatives=[direct,first].map(work=>reload+work-borrow);
    assert.equal(loss(reload,direct,first,borrow),Math.max(0,Math.min(...alternatives)));
  }
});
test('only displaced service is priced, incomplete evidence cannot fund an optional eviction',async()=>{
  const text=price('lifetime.mjs',readFileSync('src/prism/lifetime.mjs','utf8'));
  const {displacement}=await import('data:text/javascript,'+encodeURIComponent(text.slice(0,text.indexOf('import '))+
    text.slice(text.indexOf('const price='))));
  const v={measure:()=>({write:2,restore:123}),bytes:100,forecast:{p:0.5,current:true}};
  const quote=()=>displacement([v],0,0,0)?.micros;
  assert.equal(quote(),2+123/2);
  v.recovery={time:0,count:0};
  assert.equal(quote(),undefined);
  v.recovery={time:30,count:3};
  assert.equal(quote(),7);
  v.service={direct:31,first:3,repeat:1};
  assert.equal(quote(),8);
  v.next=1;
  assert.equal(quote(),14);
  v.service.first=41;
  assert.equal(quote(),42);
  assert.deepEqual(v.measure(),{write:2,restore:123});
});
test('claim replay rejects an unseen owner, loss of a consumer and false restoration evidence',()=>{
  const stream=JSON.parse(gunzipSync(readFileSync('prism/debt/events.json.gz')));
  const group=stream.find(g=>g.role==='expert');
  const first=group.claims[0];
  group.claims[0]=-1;
  assert.throws(()=>inspect(stream));
  group.claims[0]=first;
  group.proofs.length=0;
  assert.throws(()=>inspect(stream));
  group.claims.pop();
  assert.throws(()=>inspect(stream));
});
test('Console receipts bind the re-entry compiler, counterfactual and both browser orders',async()=>{
  const {verify}=await import('../tools/debt/verify.mjs');
  const receipt=JSON.parse(readFileSync('prism/debt/equivalence.json'));
  assert.equal(await verify('prism/debt'),receipt.checkpoint.checkpointKappa);
});
