import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { product } from '../src/prism/qwen.mjs';
import { nativeHost } from '../src/prism/provider.mjs';
import { modelKappa } from '../src/prism/admission.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};

async function fixture(t, nextn = false, overrides = {}) {
  const {workers,providerKappa,prediction} = nativeHost(2,nextn);
  const {host,routes} = graph.facets.api.native;
  const calls = [];
  const server = createServer(async (req,res)=>{
    if (req.url === routes.health) {
      res.end(JSON.stringify({status:'ok',model:product.id,weights:product.root,modelKappa,workers,providerKappa,prediction,...overrides}));
      return;
    }
    assert.equal(req.url,routes.chat);
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = JSON.parse(Buffer.concat(parts));
    calls.push(body);
    const answer = body.messages.at(-1).content;
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    const frame = value => res.write('data: '+JSON.stringify(value)+'\r\n\r\n');
    frame({choices:[{delta:{content:'Reviewed\n'},finish_reason:null}]});
    frame({choices:[{delta:{content:'ok'},finish_reason:'stop'}],
      timings:nextn ? {draft_n:2,draft_n_accepted:1} : {predicted_n:2}});
    if (answer !== 'missing usage') frame({choices:[],usage:{prompt_tokens:3,
      completion_tokens:2,total_tokens:5,prompt_tokens_details:{cached_tokens:2}}});
    res.end('data: [DONE]\n\n');
  });
  server.listen(0,host);
  await once(server,'listening');
  t.after(()=>server.close());
  return {calls,async run(...tasks) {
    const agent = spawn(process.execPath,['tools/agent.mjs','--port',String(server.address().port),'--pipeline']);
    let out = '', err = '';
    agent.stdout.setEncoding('utf8').on('data',c=>out+=c);
    agent.stderr.setEncoding('utf8').on('data',c=>err+=c);
    agent.stdin.end(tasks.map(v=>JSON.stringify(v)).join('\n'));
    const [code] = await once(agent,'close');
    return {code,out,err};
  }};
}

test('pipeline serializes complete local reviews, retaining per-task usage and source scope',async t=>{
  const {run,calls}=await fixture(t);
  const a={id:'weights',task:'review',system:'inspect',files:['package.json']};
  const b={id:'state',task:'check'};
  const {code,out,err}=await run(a,b);
  assert.equal(code,0,err);
  const answers=out.trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(answers.map(r=>r.id),[a.id,b.id]);
  assert.ok(answers.every(r=>r.modelKappa===modelKappa && r.content==='Reviewed\nok' &&
    r.usage.generated===2 && r.usage.cached===2 && r.usage.prefill===1));
  assert.equal(calls.length,2);
  assert.equal(calls[0].messages[0].content,a.system);
  assert.match(calls[0].messages[1].content,/package.json/);
  assert.deepEqual(calls[1].messages,[{role:'user',content:b.task}]);
  assert.ok(calls.every(r=>r.stream_options.include_usage && !Object.hasOwn(r,'max_tokens')));
});

test('failed local tasks stop the pipeline before releasing an unconfirmed answer',async t=>{
  const {run,calls}=await fixture(t);
  const next={id:'later',task:'check'};
  for (const files of [['../package.json'],['.local/atlas/review.txt']]) {
    const result=await run({...next,files});
    assert.notEqual(result.code,0);
    assert.match(result.err,/Expected a tracked source path/);
  }
  assert.equal(calls.length,0);
  const result=await run({id:'early',task:'missing usage'},next);
  assert.notEqual(result.code,0);
  assert.match(result.err,/Incomplete Qwen result/);
  assert.equal(result.out,'');
  assert.equal(calls.length,1);
});

test('agent admits the active prediction role before streaming a task',async t=>{
  const task = {id:'review',task:'check'};
  const draft = await fixture(t,true);
  const result = await draft.run(task);
  assert.equal(result.code,0,result.err);
  assert.deepEqual(JSON.parse(result.out).usage.draft,{proposed:2,accepted:1,rejected:1});
  const invalid = await fixture(t,true,{providerKappa:nativeHost(2,false).providerKappa});
  const rejected = await invalid.run(task);
  assert.notEqual(rejected.code,0);
  assert.match(rejected.err,/admitted provider/);
  assert.equal(invalid.calls.length,0);
});
