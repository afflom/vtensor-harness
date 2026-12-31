import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rowAccess} from '../src/prism/row-access.mjs';
import {successorOf} from '../src/prism/row-successor.mjs';
import {validate,verify} from '../tools/prefix/verify.mjs';
import trials from '../prism/prefix/trials.json' with {type:'json'};

const head=key=>({head:{key}});
const live={tokens:[1,2],frontier:'previous',owner:'a',operands:head('binding')};
function demand(prompt,key,units=1,owner='a',binding='binding'){
  return {request:{prompt},key,job:{units,operands:head(binding)},owner};
}

test('a strict successor uses only the currently disclosed row and preserves reader precedence',()=>{
  const wave=rowAccess();
  const independent=demand([4],'other');
  const advance=demand([1,2,3],'longer',3);
  const read=demand([1,2,3],'longer');
  const again=demand([1,2],'previous');
  for(const entry of [independent,advance,read,again])wave.add(entry);
  for(const expected of [again,read,advance,independent]){
    assert.equal(successorOf(wave,live),expected);
    wave.remove(expected);
  }
  assert.equal(successorOf(wave,live),undefined);
});

test('scope, cache consent and live coordinates are necessary to reorder a wave',()=>{
  const pending=rowAccess();
  const other=demand([4],'other');
  pending.add(other);
  for(const item of [
    demand([1,2,3],'account',1,'b'),demand([1,2,3],'template',1,'a','new'),
    demand([1,2,3],undefined),demand([1,3,4],'different'),demand([1],'rewind'),
    demand('123','text'),demand(undefined,'chat')
  ])pending.add(item);
  assert.equal(successorOf(pending,live),other);
  const good=demand([1,2,3],'longer');
  pending.add(good);
  for(const prior of [undefined,{...live,frontier:undefined},{...live,tokens:[]},
                      {...live,tokens:undefined},{...live,tokens:[1,null]}]){
    assert.equal(successorOf(pending,prior),other);
  }
  assert.equal(successorOf(pending,live),good);
  pending.remove(good);
  assert.equal(successorOf(pending,live),other);
});

test('the observations bind scores, actual work, dispatch order and host',async()=>{
  await verify('prism/prefix');
  const hosts=trials.coding.slice(0,2).map(r=>r.host);
  for(const tamper of [
    s=>s.rows[2].usage.cached--,s=>s.rows[1].scores[0][1][0][1]++,
    s=>s.order.reverse(),s=>s.rows[2].unconfirmed++,s=>s.workers++,
    s=>s.rows[1].providerKappa='',s=>s.elapsedMs=0
  ]){
    const evidence=structuredClone(trials.coding);
    tamper(evidence[1]);
    assert.throws(()=>validate(evidence,hosts));
  }
});
test('a later wave cannot displace a closed wave, and reordering grants no permission to borrow',()=>{
  const ready=rowAccess(),later=rowAccess();
  const expired=demand([1,2,3],'withdrawn');
  const oldest=demand([7,8],'ordinary');
  const tail=demand([1,2,3,4],'later');
  ready.add(oldest);ready.add(expired);later.add(tail);
  assert.equal(successorOf(ready,live),expired);
  ready.remove(expired);
  assert.equal(successorOf(ready,live),oldest);
  assert.equal(ready.order.size,1);
  assert.equal(later.order.size,1);
  assert.equal(successorOf(ready,undefined),oldest);
});

import {consumers} from '../.agents/skills/prism-host-performance/scripts/review.mjs';
test('peer evidence follows the measured hosts even in reversed companion trials',()=>{
  const [coding,point]=consumers(trials);
  assert.deepEqual(coding.map(t=>t.changedHost),[false,true,true,false]);
  assert.deepEqual(point.map(t=>t.changedHost),[true,false]);
  for(const report of [...coding,...point]){
    assert(!JSON.stringify(report).includes('blake3:'));
    for(const row of report.consumers)assert(!('scores' in row));
  }
  for(const edit of [
    runs=>runs.pop(),
    runs=>runs[0].host=runs[1].host,
    runs=>runs[0].host='unmeasured',
    runs=>runs[0].concurrent=false,
    runs=>runs[0].rows[0].scores=[],
    runs=>runs[0].wallMs=Infinity,
    runs=>runs[0].rows[0].waitMs=-1
  ]){
    const copy=structuredClone(trials);
    edit(copy.point);
    assert.throws(()=>consumers(copy));
  }
});
