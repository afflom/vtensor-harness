import test from 'node:test';
import assert from 'node:assert/strict';
import {lower} from '../tools/idle/site.mjs';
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

test('an idle frontier regains only its actual submitted path',async()=>{
  const {ask,calls}=await host();
  (await ask([1,2])).finish('ok');
  await Promise.resolve();
  const jobs=[ask([8,9]),ask([1,2,3,4]),ask([1]),ask([1,2,3])];
  for(const i of [3,1,0,2])(await jobs[i]).finish('ok');
  assert.deepEqual(calls.map(c=>c.prompt),[[1,2],[1,2,3],[1,2,3,4],[8,9],[1]]);
});
test('idle scheduling cannot borrow across origin, authority, tool, consent or failure',async()=>{
  const {ask,calls}=await host();
  for(const [source,options,result] of [
    [[1,9],{},'ok'],[[1,2],{prompt_cache_key:'p'},'ok'],[[1,2],{tools:[] ,tool_choice:'none'},'ok'],
    [[1,2],{cache_prompt:false},'ok'],[[1,2],{},'cancelled']
  ]){
    (await ask(source,options)).finish(result);
    const jobs=[ask([1,2,3,4]),ask([1,2,3])];
    for(const job of jobs)(await job).finish('ok');
    assert.deepEqual(calls.slice(-2).map(c=>c.prompt),[[1,2,3,4],[1,2,3]]);
  }
});

test('idle receipts bind settlement before submission, independent scores and physical work',async()=>{
  const {validate,verify}=await import('../tools/idle/verify.mjs');
  const {readFileSync}=await import('node:fs');
  const {coding}=JSON.parse(readFileSync('prism/idle/trials.json'));
  const hosts=coding.slice(0,2).map(r=>r.host);
  validate(coding,hosts,'coding');
  for(const edit of [
    t=>t.rows[1].waitMs=t.elapsedMs,
    t=>t.rows[1].scores[0][1][0][1]++,
    t=>t.rows[1].usage.cached--,
    t=>t.order.reverse(),
    t=>t.rows[1].sourceBytes=-1
  ]){
    const copy=structuredClone(coding);
    edit(copy[1]);
    assert.throws(()=>validate(copy,hosts,'coding'));
  }
  assert(await verify('prism/idle'));
});
