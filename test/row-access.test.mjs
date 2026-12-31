import test from 'node:test';
import assert from 'node:assert/strict';
import {rowAccess} from '../src/prism/row-access.mjs';
import {outputPlan} from '../src/prism/context.mjs';
import {product} from '../src/prism/qwen.mjs';

const job=(key,request)=>({key,job:outputPlan(request,product.context)});
test('an open generation cannot overwrite an admitted terminal read of the same row',()=>{
  for(const field of ['max_completion_tokens','max_tokens','n_predict']){
    for(const bound of [{},{[field]:-1},{[field]:2}]){
      const writes=job('state',bound),reads=job('state',{[field]:1});
      const other=job('unrelated',{[field]:1});
      const set=rowAccess();
      for(const item of [other,writes,reads])set.add(item);
      assert.equal(set.first('state'),reads);
      assert.equal(set.first('another'),other);
      set.remove(other);
      assert.equal(set.first(),reads);
      set.remove(reads);
      assert.equal(set.first('state'),writes);
      set.remove(writes);
      assert.equal(set.order.size,0);
      assert.equal(set.first('state'),undefined);
    }
  }
});
test('withdrawal has no effect on a distinct reader or on arrival order within an access class',()=>{
  const pending=rowAccess();
  const writes=[job('a',{}),job('a',{max_tokens:3})];
  const reads=Array.from({length:3},()=>job('a',{max_tokens:1}));
  const uncached=job(undefined,{max_tokens:1});
  for(const item of [uncached,...writes,...reads])pending.add(item);
  assert.equal(pending.first(),uncached);
  pending.remove(reads[1]);
  for(const item of [reads[0],reads[2],...writes,uncached]){
    assert.equal(pending.first('a'),item);
    pending.remove(item);
  }
  assert.equal(pending.order.size,0);
});

import {verify,validate} from '../tools/access/verify.mjs';
import {consumers} from '../.agents/skills/prism-host-performance/scripts/review.mjs';
import trials from '../prism/access/trials.json' with {type:'json'};

test('row access binds the worker, numerical agreement and actual physical demand',async()=>{
  await verify('prism/access');
  const hosts=trials.coding.slice(0,2).map(r=>r.host);
  for(const corrupt of [
    run=>run.order.reverse(),
    run=>run.rows[1].scores[1][1][0][1]++,
    run=>run.rows[2].usage.cached--,
    run=>run.rows[2].sourceBytes++,
    run=>run.rows[2].unconfirmed++,
    run=>run.concurrent=false,
    run=>run.wallMs=0
  ]){
    const runs=structuredClone(trials.coding);
    corrupt(runs[1]);
    assert.throws(()=>validate(runs,hosts));
  }
});

test('peer evidence keeps the execution order and excludes the actual inputs, outputs and authorities',()=>{
  const [runs]=consumers(trials);
  assert.deepEqual(runs.map(r=>r.changedHost),[false,true,true,false]);
  assert.deepEqual(runs[1].execution,[0,2,1]);
  assert.doesNotMatch(JSON.stringify(runs),/blake3|scores|input|prompt|providerKappa/);
});

test('every ordering and withdrawal preserves the oldest eligible group and serves its readers before writes',()=>{
  function* orders(items){
    if(!items.length)yield [];
    for(const item of items){
      for(const tail of orders(items.filter(other=>other!==item)))yield [item,...tail];
    }
  }
  const requests=[job('a',{}),job('b',{}),job('a',{max_tokens:1}),job('b',{n_predict:1}),job(undefined,{})];
  for(const arrival of orders(requests))for(const withdrawal of [undefined,...requests]){
    for(const initial of [undefined,'a','b']){
      const pending=rowAccess();
      for(const entry of arrival)pending.add(entry);
      if(withdrawal)pending.remove(withdrawal);
      const available=arrival.filter(r=>r!==withdrawal);
      let live=initial;
      while(available.length){
        const anchor=available.find(r=>live&&live===r.key)??available[0];
        const reader=available.find(r=>anchor.key&&anchor.key===r.key&&r.job.units===1);
        const chosen=pending.first(live);
        assert.equal(chosen,reader??anchor);
        pending.remove(chosen);
        available.splice(available.indexOf(chosen),1);
        live=chosen.job.units===1?chosen.key:undefined;
      }
      assert.equal(pending.order.size,0);
    }
  }
});
