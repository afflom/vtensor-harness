import test from 'node:test';
import assert from 'node:assert/strict';
import {successors} from '../src/prism/successors.mjs';
import {sequenceGrants} from '../src/prism/grant.mjs';
import {product} from '../src/prism/qwen.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import {createTelemetry} from '../src/telemetry.mjs';

function lane(){
  const reserve=sequenceGrants(product.root,undefined,graph.facets.desiredState.execution.browserGraph);
  const calls=[];
  const submit=successors(product.root,reserve,(job,measure)=>{
    calls.push(job.operands);
    measure(()=>({unconfirmed:0,started:calls.length}));
    return job.admit();
  });
  return {calls,ask:(body,scope)=>submit(body,product.context,scope)};
}
const request=content=>({messages:[{role:'user',content}]});
const a=request('question');
const b=request('different');
const other={...a,logit_bias:{'12':false}};
function reply(lease,generated=1){
  lease.chunk({choices:[{index:0,delta:{content:'answer'},finish_reason:'stop'}],
    usage:{prompt_tokens:3,completion_tokens:generated,total_tokens:3+generated,
      prompt_tokens_details:{cached_tokens:0}}});
  return lease.finish('ok');
}
test('prepare independent demands while busy and consume a compatible frontier first',async()=>{
  const {ask,calls}=lane();
  const seed=ask(a),diverge=ask(b),sample=ask(other);
  assert.equal(calls.length,1);
  const root=reply(seed);
  const second=await sample;
  assert.equal(calls.length,2);
  assert.equal(calls[1].hashed,0);
  assert.equal(calls[1].common,1);
  assert.equal(calls[0].head,calls[1].head);
  assert.notEqual(calls[0].demand,calls[1].demand);
  const receipt=reply(second);
  assert.notEqual(receipt.input,root.input);
  assert.equal(receipt.costs.started,2);
  reply(await diverge);
  assert.equal(calls.length,3);
});
test('later matching consumers cannot continually pass an admitted unrelated request',async()=>{
  const {ask,calls}=lane();
  const first=ask(a),old=ask(b),same=ask(a);
  reply(first);
  const next=await same,later=ask(a);
  reply(next);
  reply(await old);
  reply(await later);
  assert.equal(calls.length,4);
  assert.notEqual(calls[2].head,calls[3].head);
});
test('cancelled pending consumers require no physical lease and expired authorities cannot run',async()=>{
  const {ask,calls}=lane();
  const controller=new AbortController();
  let valid=true;
  const first=ask(a),queued=ask(other,{signal:controller.signal});
  const revoked=ask(a,{scope(){if(!valid)throw Error('retired');}});
  const rest=ask(b);
  controller.abort();
  await assert.rejects(queued,{name:'AbortError'});
  valid=false;
  reply(first);
  await assert.rejects(revoked,/retired/);
  reply(await rest);
  assert.equal(calls.length,2);
});
test('principal boundaries, interrupted producers and declined retention force independent evaluation',async()=>{
  const {ask}=lane();
  const active=ask(a),other=ask(a,{headers:{authorization:'different'}});
  reply(active);
  const cross=await other;
  assert.equal(cross.cachePrompt,false);
  cross.finish('cancelled');
  const fresh=ask(a);
  assert.equal(fresh.cachePrompt,false);
  reply(fresh);
  const declined=ask({...a,cache_prompt:false});
  assert.equal(declined.cachePrompt,false);
  reply(declined);
  const isolated=ask(a);
  assert.equal(isolated.cachePrompt,false);
  reply(isolated);
  assert.equal(ask(a).cachePrompt,undefined);
});
test('a multi-token answer leaves no preferential claim on its original input row',async()=>{
  const {ask}=lane();
  const active=ask(a),first=ask(b),second=ask(other);
  reply(active,2);
  reply(await first);
  reply(await second);
});
test('observed streaming failure releases the slot only after the error settles',async()=>{
  const {ask}=lane();
  const sdk=createTelemetry();
  try{
    const lease=ask(a),waiting=ask(b);
    const op=lease.observe(sdk.begin('gen_ai.chat'));
    assert.throws(()=>op.end('ok'),/Incomplete/);
    assert.equal(lease.receipt.outcome,'error');
    const next=await waiting;
    assert.equal(next.cachePrompt,false);
    reply(next);
  }finally{await sdk.shutdown();}
});

import {checkpointStages} from '../src/prism/checkpoint-stages.mjs';

test('verified checkpoint owns shared immutable headers and assembly, not rewritten offsets',async()=>{
  const files=[new Blob(['a']),new Blob(['b'])],seen=[];
  const stage=checkpointStages({readHeader(blob){seen.push(blob);return blob;}},
    async(s,parser)=>({parser,indices:await Promise.all(s.files.map(f=>parser.readHeader(f)))}),
    async(s,parser)=>[new Blob(await Promise.all(s.files.map(f=>parser.readHeader(f))))]);
  const s={files,size:files.reduce((n,f)=>n+f.size,0)},first=stage(s);
  assert.throws(()=>first.weights(),/layout/);
  const [a,b]=await Promise.all([first.pages(),stage(s).pages()]);
  assert.equal(a,b);
  const bytes=[],span={bytes:n=>bytes.push(n)};
  const [x,y]=await Promise.all([first.weights(span),stage(s).weights(span)]);
  assert.deepEqual(bytes.sort(),[0,s.size]);
  assert.equal(x,y);
  assert.ok(Object.isFrozen(x));
  assert.deepEqual(seen,files);
  assert.equal(await a.parser.readHeader(x[0]),x[0]);
  assert.notEqual(await stage({files}).pages(),a);
  assert.deepEqual(seen,[...files,x[0],...files]);
});

test('rejected and abandoned placement do not retain header or assembly authority',async()=>{
  let count=0;
  const snapshot={};
  const stage=checkpointStages({readHeader(){return ++count;}},
    (s,p)=>p.readHeader(s),()=>{throw Error('invalid shard');});
  const a=stage(snapshot);
  assert.equal(await a.pages(),1);
  a.discard();
  const b=stage(snapshot);
  assert.equal(await b.pages(),2);
  await assert.rejects(b.weights(),/invalid shard/);
  assert.equal(await stage(snapshot).pages(),3);
  a.discard();
  assert.equal(await stage(snapshot).pages(),3);
});

import {verify,validate} from '../tools/successors/verify.mjs';
import report from '../prism/verification.json' with {type:'json'};
import trials from '../prism/successors/trials.json' with {type:'json'};

test('the published comparison binds both execution orders and the preceding numerical provider',async()=>{
  await verify('prism/successors');
});
test('matching winners alone cannot authorize a changed score or a concealed transport',()=>{
  const hosts=trials.coding.map(r=>r.host);
  for(const change of [
    row=>row.scores[0][1][0][1]++,
    row=>row.sourceBytes++,
    row=>row.unconfirmed++,
    row=>row.usage.prefill++
  ]){
    const rows=structuredClone(trials.coding);
    change(rows.find(r=>r.concurrent).rows.find(r=>r.name==='resample'));
    assert.throws(()=>validate(rows,report.coding,hosts));
  }
});
