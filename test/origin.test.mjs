import test from 'node:test';
import assert from 'node:assert/strict';
import {lower} from '../tools/origin/site.mjs';
import {identity} from '../src/prism/intent.mjs';
import {conversations,requestOwner} from '../src/prism/conversation.mjs';
import {product} from '../src/prism/qwen.mjs';
import {outputPlan} from '../src/prism/context.mjs';

async function host(){
  const reader=(await lower()).compiled['weight-reader'];
  const start=reader.indexOf('function audience(weights, request, headers)');
  const end=reader.indexOf('\nexport {',start);
  assert(start>=0&&end>start);
  const successors=Function('identity','requestOwner','conversations',
    reader.slice(start,end)+'\nreturn successors;')(identity,requestOwner,conversations);
  const calls=[];
  const reserve={prepare(request,context,_measure,_declaration,bind){
    return {request,operands:bind(request),...outputPlan(request,context)};
  }};
  const lane=successors(product.root,reserve,job=>{
    calls.push(job.request);
    return {finish(outcome){
      this.receipt={outcome,usage:{generated:1}};
      return this.receipt;
    }};
  });
  return {calls,ask:(prompt,args={},scope)=>lane({prompt,n_predict:1,...args},product.context,scope)};
}

test('initial admission resolves the closed set before the first physical grant',async()=>{
  const {ask,calls}=await host();
  const jobs=[ask([1,2,3]),ask([1,2]),ask([1])];
  assert.equal(calls.length,0);
  const first=await jobs[2];
  const later=ask([1]);
  first.finish('ok');
  for(const job of [jobs[1],jobs[0],later])(await job).finish('ok');
  assert.deepEqual(calls.map(x=>x.prompt),[[1],[1,2],[1,2,3],[1]]);
});
test('initial planning cannot invent prefix, permission or terminal effects',async()=>{
  const {ask,calls}=await host();
  const a=ask([1,2,3]);
  const sibling=ask([1,4]);
  const revoked=new AbortController();
  const gone=ask([1],{},{signal:revoked.signal});
  const writer=ask([1,2],{n_predict:2});
  const partition=ask([1],{prompt_cache_key:'other'});
  const privateInput=ask([1],{cache_prompt:false});
  revoked.abort();
  await assert.rejects(gone,{name:'AbortError'});
  assert.deepEqual(calls.map(x=>x.prompt),[[1,2,3]]);
  for(const job of [a,sibling,writer,partition,privateInput])(await job).finish('ok');
  assert.equal(calls.length,5);
});

test('initial authorization is rechecked at issue and withdrawal cannot strand the lane',async()=>{
  const {ask,calls}=await host();
  const controller=new AbortController();
  const withdrawn=ask([1],{},{signal:controller.signal});
  controller.abort();
  let active=true;
  const expired=ask([1,2],{},{scope(){if(!active)throw Error('expired');}});
  const pending=ask([1,2,3]);
  active=false;
  await Promise.all([assert.rejects(withdrawn,{name:'AbortError'}),assert.rejects(expired,/expired/)]);
  const first=await pending;
  assert.deepEqual(calls.map(x=>x.prompt),[[1,2,3]]);
  first.finish('cancelled');
  const next=await ask([1,2,3]);
  assert.equal(next.cachePrompt,false);
  next.finish('ok');
});

test('the published first grant comparison binds individual scores and physical work',async()=>{
  const {validate,verify}=await import('../tools/origin/verify.mjs');
  const {readFileSync}=await import('node:fs');
  const read=dir=>JSON.parse(readFileSync('prism/'+dir+'/trials.json'));
  const {coding}=read('origin');
  const prior=read('chain').coding;
  const hosts=coding.map(r=>r.host);
  const {consumers}=await import("../.agents/skills/prism-host-performance/scripts/review.mjs");
  assert.equal(consumers({coding})[0].length,coding.length);
  assert.throws(()=>consumers({coding:coding.slice(0,2)}));
  await verify('prism/origin');
  for(const alter of [
    run=>run.order.reverse(),
    run=>run.rows[1].usage.cached++,
    run=>run.rows[0].scores[0][1][0][1]++,
    run=>run.rows[1].unconfirmed++,
    run=>run.rows[2].providerKappa+='!',
    run=>run.elapsedMs=0
  ]){
    const data=structuredClone(coding);
    alter(data[1]);
    assert.throws(()=>validate(data,hosts,prior));
  }
});
