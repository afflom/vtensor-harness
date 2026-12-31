import test from 'node:test';
import assert from 'node:assert/strict';
import {witness,upgrade,verify} from '../tools/witness/verify.mjs';
import leases from '../prism/witness/leases.json' with {type:'json'};
import migration from '../prism/witness/upgrade.json' with {type:'json'};
import result from '../prism/witness/result.json' with {type:'json'};

test('independent read intervals and restart subscribers share one check per generation',()=>{
  witness(leases);
  for(const alter of [
    x=>x.initial.checks++, x=>x.initial.borrowedBytes--,x=>x.restored.inflight++,
    x=>x.restored.promotions--,x=>x.restored.suspensions--,x=>x.closed.retainedBytes++,
    x=>x.closed.discharged--,x=>x.spans.reverse(),x=>x.spans[0].bytes--
  ]){
    const sample=structuredClone(leases);
    alter(sample);
    assert.throws(()=>witness(sample));
  }
});
test('a transferred demand cannot transfer verification authority or change numerical state',()=>{
  upgrade(migration,result.build);
  for(const alter of [
    x=>x.stream.saved.owner+='!',x=>x.stream.next.cached--,
    x=>x.stream.next.verification.prepared++,x=>x.stream.next.settled.prepared--,
    x=>x.next.scores=x.first.scores,x=>x.next.verification.inflight++,
    x=>x.next.settled.verifiedBytes=0,x=>x.first.modelKappa=x.next.modelKappa
  ]){
    const sample=structuredClone(migration);
    alter(sample);
    assert.throws(()=>upgrade(sample,result.build));
  }
});
test('release binds authority, implementation, proof lifetimes and independent numerical controls',async()=>{
  await verify('prism/witness');
});
