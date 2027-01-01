import test from 'node:test';
import assert from 'node:assert/strict';
import {lower} from '../tools/components/site.mjs';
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
      this.receipt={outcome,usage:{generated:1,prompt:job.request.prompt.length}};
      return this.receipt;
    }};
  });
  return {calls,ask:(prompt,args={},scope)=>lane({prompt,n_predict:1,...args},product.context,scope)};
}

test('submitted dependencies order a new component after an unrelated terminal row',async()=>{
  const {ask,calls}=await host();
  (await ask([0])).finish('ok');
  const jobs=[ask([1,2,3]),ask([7]),ask([1]),ask([1,2]),ask([1],{logit_bias:{1:false}})];
  for(const i of [2,4,3,0,1])(await jobs[i]).finish('ok');
  assert.deepEqual(calls.map(r=>r.prompt),[[0],[1],[1],[1,2],[1,2,3],[7]]);
});
test('a live successor keeps priority over a disconnected chain and a shorter historical prefix',async()=>{
  const {ask,calls}=await host();
  (await ask([5,6])).finish('ok');
  const jobs=[ask([7,8]),ask([7]),ask([5]),ask([5,6,7]),ask([5,6])];
  for(const i of [4,3,1,0,2])(await jobs[i]).finish('ok');
  assert.deepEqual(calls.map(r=>r.prompt),[[5,6],[5,6],[5,6,7],[7],[7,8],[5]]);
});
test('disconnected inputs never turn withdrawn, writing or unauthorized reads into parents',async()=>{
  const {ask,calls}=await host();
  (await ask([0])).finish('ok');
  const first=ask([1,2,3]);
  const abort=new AbortController();
  const withdrawn=ask([1],{},{signal:abort.signal});
  const other=ask([1],{prompt_cache_key:'other'});
  const writer=ask([1,2],{n_predict:2});
  const denied=ask([1],{cache_prompt:false});
  abort.abort();
  await assert.rejects(withdrawn);
  for(const job of [first,other,writer,denied])(await job).finish('ok');
  assert.deepEqual(calls.map(r=>r.prompt),[[0],[1,2,3],[1],[1,2],[1]]);
});

test('Chromium evidence binds each disclosure, input cost and independent probability vector',async()=>{
  const {validate,verify}=await import('../tools/components/verify.mjs');
  const {coding}=JSON.parse((await import('node:fs')).readFileSync('prism/components/trials.json'));
  const hosts=coding.slice(0,2).map(r=>r.host);
  validate(coding,hosts);
  for(const edit of [
    t=>t.rows[1].waitMs=t.elapsedMs,
    t=>t.rows[1].scores[0][1][0][1]++,
    t=>t.rows[1].usage.cached--,
    t=>t.order.reverse(),
    t=>t.rows[1].sourceBytes=-1
  ]){
    const copy=structuredClone(coding);
    edit(copy[1]);
    assert.throws(()=>validate(copy,hosts));
  }
  assert(await verify('prism/components'));
});
