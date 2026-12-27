import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { product } from '../src/prism/qwen.mjs';
import { nativeHost } from '../src/prism/provider.mjs';
import { modelKappa } from '../src/prism/admission.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};

async function fixture(t, overrides = {}) {
  const {workers,providerKappa,prediction} = nativeHost(2);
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
    res.writeHead(200,{'Content-Type':'text/event-stream',
      'X-Prism-Provider':answer==='switch provider' ? nativeHost(3).providerKappa : providerKappa});
    const frame = value => res.write('data: '+JSON.stringify(value)+'\r\n\r\n');
    frame({choices:[{delta:{content:'Reviewed\n'},finish_reason:null}]});
    frame({choices:[{delta:{content:'ok'},finish_reason:'stop'}],
      timings:{predicted_n:2}});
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
  assert.deepEqual(calls[1].messages,[{role:'system',content:product.systemPrompt},{role:'user',content:b.task}]);
  assert.ok(answers.every(r=>r.providerKappa===nativeHost(2).providerKappa && r.receiptKappa.startsWith('blake3:')));
  assert.notEqual(answers[0].receiptKappa,answers[1].receiptKappa);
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

test('agent refuses mismatched provider evidence before sending a task',async t=>{
  for (const mismatch of [{providerKappa:nativeHost(3).providerKappa},{prediction:{role:'draft'}}]) {
    const invalid = await fixture(t,mismatch);
    const rejected = await invalid.run({id:'review',task:'check'});
    assert.notEqual(rejected.code,0);
    assert.match(rejected.err,/admitted provider/);
    assert.equal(invalid.calls.length,0);
  }
});

test('agent refuses a provider change between admission and delivery',async t=>{
  const {run}=await fixture(t);
  const result=await run({id:'drift',task:'switch provider'});
  assert.notEqual(result.code,0);
  assert.match(result.err,/different provider/);
  assert.equal(result.out,'');
});

test('pipeline reuses only an identical settled computation across task IDs',async t=>{
  const {run,calls}=await fixture(t);
  const source={id:'a',task:'read',files:['package.json']};
  const {code,out,err}=await run(source,{...source,system:'different'},
    {...source,files:[]},{...source,id:'b'});
  assert.equal(code,0,err);
  const [first,role,scope,replay]=out.trim().split('\n').map(JSON.parse);
  assert.equal(calls.length,3);
  assert.deepEqual(first.work,{prefill:1,generated:2});
  assert.equal(first.reused,false);
  assert.equal(new Set([first,role,scope].map(r=>r.inputKappa)).size,3);
  assert.deepEqual(replay,{...first,id:'b',reused:true,work:{prefill:0,generated:0}});
});
