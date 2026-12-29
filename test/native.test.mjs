import { nativeHost } from '../src/prism/provider.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { acquire } from '../src/native/cache.mjs';
import { answerHistory, createAPI, target } from '../src/native/api.mjs';
import { product, verifiedSnapshot } from '../src/prism/qwen.mjs';
import { nativeDecision, modelKappa } from '../src/prism/admission.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { kappa } from '../src/prism/runtime.mjs';

const evidence = Object.fromEntries(target.contracts.flatMap(c =>
  [...(c.all ?? []), ...Object.values(c.on ?? {}).flat()].map(k=>[k,true])));

test('native admission requires every observed fact and binds graph witnesses itself', () => {
  for (const action of target.operations) {
    assert.ok(nativeDecision(action,evidence).allowed);
    for (const contract of target.contracts) {
      for (const key of [...(contract.all ?? []), ...(contract.on?.[action] ?? [])]) {
        if (['closedProcessLinks','transitionTable','operationGrant','verifiedFlow','catalogClosure','portableGuest'].includes(key)) continue;
        assert.equal(nativeDecision(action,{...evidence,[key]:false}).allowed,false, action+' '+key);
      }
    }
  }
  assert.throws(()=>nativeDecision('import',evidence));
  assert.ok(!nativeDecision('generate',{...evidence,providerEvidence:false}).allowed);
});

test('Qwen checkpoint is the sole browser source even if an unrelated model is cached', async () => {
  await assert.rejects(verifiedSnapshot({size:product.size,url:'https://example.org/other.gguf'}),/Unexpected/);
  await assert.rejects(verifiedSnapshot({size:product.size,url:product.url,files:[],open:async()=>[]}),/count/);
  assert.ok(product.shards.every(s=>s.url.startsWith('https://')));
  assert.equal(product.size,product.shards.reduce((sum,s)=>sum+s.bytes,0));
});

test('download resumptions authenticate both the prefix and suffix before publication', async t => {
  const dir = await mkdtemp(join(tmpdir(),'qwen-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path = join(dir,'test.gguf');
  const data = Buffer.from('abcdef');
  const expected = {bytes:data.length,kappa:kappa(data),url:'https://example.org/test.gguf'};
  await writeFile(path+'.part','abc');
  await assert.rejects(acquire(path,expected,{fetcher:async()=>new Response(data)}),/response/);
  for (const range of ['bytes 2-5/6', 'bytes 3-4/6', 'bytes 3-5/7']) {
    await assert.rejects(acquire(path,expected,{fetcher:async()=>new Response('def',{
      status:206, headers:{'Content-Range':range}
    })}),/response/);
    assert.equal(await readFile(path+'.part','utf8'),'abc');
  }
  const fetcher = async (_,opts) => {
    assert.equal(opts.headers.Range,'bytes=3-');
    return new Response('def',{status:206,headers:{'Content-Range':'bytes 3-5/6'}});
  };
  await writeFile(path+'.part','bad');
  await assert.rejects(acquire(path,expected,{fetcher}),/identity/);
  await assert.rejects(readFile(path),{code:'ENOENT'});
  await writeFile(path+'.part','abc');
  assert.equal((await acquire(path,expected,{fetcher})).kappa,expected.kappa);
  assert.deepEqual(await readFile(path),data);
  await writeFile(path,'badbad');
  await assert.rejects(acquire(path,expected,{fetcher:()=>assert.fail()}),/identity/);
  const fresh = path+'.new';
  await acquire(fresh,expected,{fetcher:async()=>new Response(data)});
  assert.deepEqual(await readFile(fresh),data);
});

test('native scan advice cannot authorize stale bytes or silently fail', async t=>{
  const runtime=await mkdtemp(join(tmpdir(),'qwen-advice-'));
  t.after(()=>rm(runtime,{recursive:true,force:true}));
  await mkdir(join(runtime,'bin'));
  const file=join(runtime,'sample');
  const hint=join(runtime,'bin','verify-stream');
  const bytes=Buffer.from('verified');
  const expected={bytes:bytes.length,kappa:kappa(bytes)};
  await writeFile(file,bytes);
  await assert.rejects(acquire(file,expected,{runtime}),{code:'ENOENT'});
  await writeFile(hint,'#!/bin/sh\nexit 1\n',{mode:0o700});
  await assert.rejects(acquire(file,expected,{runtime}),/advise/);
  await writeFile(hint,'#!/bin/sh\ntest -f /proc/self/fd/0\n');
  assert.equal((await acquire(file,expected,{runtime})).kappa,expected.kappa);
  await writeFile(file,Buffer.alloc(bytes.length));
  await assert.rejects(acquire(file,expected,{runtime}),/identity/);
});

test('loopback API preserves a complete prompt, serializes requests, and accounts for JSON and SSE', async t => {
  const sdk = createTelemetry({serviceName:product.id});
  const controller = new AbortController();
  const info = {id:product.id, meta:{n_ctx:product.context}};
  const calls = [];
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const api = createAPI({async waitIdle(){},info,activation:nativeHost(3),signal:controller.signal,async send(path,body) {
    assert.equal(path,target.routes.chat);
    calls.push(body);
    if (calls.length === 1) { entered.resolve(); await gate.promise; }
    const event = {choices:[{delta:{content:'π'},finish_reason:'stop'}],usage:{prompt_tokens:10000,completion_tokens:1}};
    const json = JSON.stringify(event);
    const bytes = Buffer.from(body.stream?'data: '+json+'\n\ndata: [DONE]\n\n':json);
    const split = bytes.indexOf('π')+1;
    return Object.assign(Readable.from([bytes.subarray(0,split),bytes.subarray(split)]),{
      statusCode:200,headers:{'content-type':body.stream?'text/event-stream':'application/json'}
    });
  }},evidence,sdk);
  t.after(async()=>{gate.resolve();controller.abort();api.close();api.closeAllConnections();await sdk.shutdown();});
  api.listen(0,target.host);
  await once(api,'listening');
  const base = 'http://'+target.host+':'+api.address().port;
  const health = async () => (await fetch(base+target.routes.health)).json();
  assert.equal((await health()).modelKappa,modelKappa);
  assert.deepEqual((await (await fetch(base+target.routes.models)).json()).data,[info]);
  const content = 'private '.repeat(10000)+'complete';
  const send = extra=>fetch(base+target.routes.chat,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,messages:[{role:'user',content}],...extra})});
  assert.equal((await send({model:'other'})).status,404);
  assert.equal((await send({max_tokens:product.context+1})).status,400);
  const first = send({stream:true});
  await entered.promise;
  const second = send({max_completion_tokens:8});
  while (!(await health()).queued) await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,1);
  gate.resolve();
  assert.match(await (await first).text(),/π.*\n\ndata: \[DONE\]/);
  assert.equal((await (await second).json()).usage.completion_tokens,1);
  assert.equal(calls[0].max_tokens,-1);
  assert.equal(calls[1].max_tokens,8);
  for (const body of calls) {
    assert.equal(body.chat_template_kwargs.enable_thinking,false);
    assert.equal(body.messages[0].content,product.systemPrompt);
    assert.equal(body.messages[1].content,content);
  }
  assert.equal((await health()).busy,false);
  const {spans} = await sdk.snapshot();
  assert.equal(spans.filter(s=>s.attributes['gen_ai.usage.output_tokens']===1).length,2);
  assert.ok(!JSON.stringify(spans).includes('private private'));
});

test('agent history retains complete records by charged context and evicts by recency', () => {
  const record = (prompt, generated) => ({receipt:{usage:{prompt,generated}}});
  const history = answerHistory(product.context);
  const part = product.context / 2;
  const a = record(part-1,1);
  history.set('a',a);
  history.set('b',record(1,part-1));
  assert.equal(history.get('a'),a);
  history.set('c',record(1,1));
  assert.ok(history.has('a') && history.has('c') && !history.has('b'));
  const whole = record(product.context-1,1);
  history.set('full',whole);
  assert.equal(history.get('full'),whole);
  assert.ok(!history.has('a') && !history.has('c'));
  history.clear();
  assert.ok(!history.has('full'));
});

test('a cancelled queued chat and an interrupted stream release the full context', async t => {
  const sdk = createTelemetry({serviceName:product.id});
  const lifetime = new AbortController();
  const entered = Promise.withResolvers();
  const calls = [];
  const reclaimed=Promise.withResolvers();
  const draining=Promise.withResolvers();
  const server = createAPI({async waitIdle(){draining.resolve(); await reclaimed.promise;},
    info:{id:product.id,meta:{n_ctx:product.context,n_ctx_train:product.context}},
    activation:nativeHost(2), signal:lifetime.signal,
    async send(path,body,signal) {
      if(path==='/slots')return Object.assign([Buffer.from('[{"id":7}]')],{statusCode:200});
      if(path==='/slots/7?action=erase')return Object.assign([Buffer.from('{"id_slot":7,"n_erased":0}')],{statusCode:200});
      calls.push(body);
      if (calls.length === 1) {
        entered.resolve();
        await once(signal,'abort');
        throw signal.reason;
      }
      const usage = {prompt_tokens:product.context-1,completion_tokens:1,total_tokens:product.context};
      const event = {choices:[{message:{content:'ok'},finish_reason:'stop'}],usage};
      return Object.assign(Readable.from([Buffer.from(JSON.stringify(event))]),{
        statusCode:200, headers:{'content-type':'application/json'}
      });
    }
  },evidence,sdk);
  t.after(async()=>{lifetime.abort();server.close();server.closeAllConnections();await sdk.shutdown();});
  server.listen(0,target.host);
  await once(server,'listening');
  const base = 'http://'+target.host+':'+server.address().port;
  const health = async () => (await fetch(base+target.routes.health)).json();
  const send = (signal,content) => fetch(base+target.routes.chat,{method:'POST',signal,
    headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,messages:[{role:'user',content}]})});
  const active = new AbortController(), queued = new AbortController();
  const a = assert.rejects(send(active.signal,'first'),{name:'AbortError'});
  await entered.promise;
  const b = assert.rejects(send(queued.signal,'second'),{name:'AbortError'});
  while (!(await health()).queued) await new Promise(resolve=>setImmediate(resolve));
  queued.abort();
  await b;
  while ((await health()).queued) await new Promise(resolve=>setImmediate(resolve));
  active.abort();
  await a;
  const content = 'π'.repeat(product.context)+' end';
  await draining.promise;
  const waiting = send(undefined,content);
  while (!(await health()).queued) await new Promise(resolve=>setImmediate(resolve));
  const busy=await health();
  assert.equal(busy.providerState,'Draining');
  assert.equal(busy.busy,true);
  assert.equal(calls.length,1);
  reclaimed.resolve();
  const response = await waiting;
  assert.equal((await response.json()).usage.total_tokens,product.context);
  assert.equal(calls.length,2);
  assert.equal(calls.at(-1).messages.at(-1).content,content);
  assert.equal(calls.at(-1).max_tokens,-1);
  const final = await health();
  assert.equal(final.context,product.context);
  assert.equal(final.trainedContext,product.context);
  assert.equal(final.busy,false);
  assert.equal(final.providerState,'Ready');
  assert.equal(final.queued,0);
});

test('missing private idle evidence invalidates the provider and prevents redispatch', async t => {
  const sdk = createTelemetry({serviceName:product.id});
  const lifetime = new AbortController();
  const failed = Promise.withResolvers();
  let calls = 0;
  const server = createAPI({
    info:{id:product.id,meta:{n_ctx:product.context,n_ctx_train:product.context}},
    activation:nativeHost(1), signal:lifetime.signal,
    async send() { calls++; throw Error('lost stream'); },
    async waitIdle() { failed.resolve(); throw Error('no evidence'); }
  },evidence,sdk);
  t.after(async()=>{lifetime.abort();server.close();server.closeAllConnections();await sdk.shutdown();});
  server.listen(0,target.host);
  await once(server,'listening');
  const base = 'http://'+target.host+':'+server.address().port;
  const send = () => fetch(base+target.routes.chat,{method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,messages:[{role:'user',content:'a'}]})});
  assert.equal((await send()).status,503);
  await failed.promise;
  const health=await fetch(base+target.routes.health);
  assert.equal(health.status,503);
  const result=await health.json();
  assert.equal(result.providerState,'Cold');
  assert.equal(result.queued,0);
  assert.ok(!(await send()).ok);
  assert.equal(calls,1);
});

test('streamed prefill reports counts only and releases them with the active job', async t => {
  const sdk = createTelemetry({serviceName:product.id});
  const controller = new AbortController();
  const gate = Promise.withResolvers();
  const progress = {total:product.context-1,cache:1,processed:2};
  const calls = [];
  async function* frames() {
    const data = value => Buffer.from('data: ' + JSON.stringify(value) + '\n\n');
    yield data({choices:[{delta:{role:'assistant',content:null}}],prompt_progress:{...progress,time_ms:30}});
    await gate.promise;
    yield data({choices:[{delta:{content:'ok'},finish_reason:'stop'}],
      usage:{prompt_tokens:progress.total,completion_tokens:1,total_tokens:product.context}});
    yield Buffer.from('data: [DONE]\n\n');
  }
  const api = createAPI({async waitIdle(){},info:{meta:{n_ctx:product.context}},activation:nativeHost(2),signal:controller.signal,
    async send(_,body) {
      calls.push(body);
      return Object.assign(Readable.from(frames()),{statusCode:200,headers:{'content-type':'text/event-stream'}});
    }
  },evidence,sdk);
  t.after(async()=>{gate.resolve();controller.abort();api.close();api.closeAllConnections();await sdk.shutdown();});
  api.listen(0,target.host);
  await once(api,'listening');
  const base = 'http://'+target.host+':'+api.address().port;
  const health = async()=> (await fetch(base+target.routes.health)).json();
  const response = await fetch(base+target.routes.chat,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,stream:true,messages:[{role:'user',content:'private'}]})});
  assert.equal(calls[0].return_progress,true);
  assert.deepEqual((await health()).progress,progress);
  gate.resolve();
  assert.match(await response.text(),/prompt_progress[\s\S]*\[DONE\]/);
  assert.equal((await health()).progress,null);
  const {spans} = await sdk.snapshot();
  const event = spans.flatMap(span=>span.events).find(e=>e?.name==='prompt_progress');
  assert.equal(event.attributes['vtensor.compute.processed_positions'],progress.processed);
  assert.ok(!JSON.stringify(spans).includes('private'));
});

test('Chat publishes DONE only after the private idle barrier and verified successor claim', async t=>{
  const events=[];
  const sdk=createTelemetry({serviceName:product.id});
  const controller=new AbortController();
  const api=createAPI({
    signal:controller.signal,activation:nativeHost(1),info:{meta:{n_ctx:product.context}},
    transfer:{begin:async()=>()=>events.push('retain')},
    async waitIdle(){events.push('idle');},
    async send(){
      const frame={choices:[{delta:{content:'ok'},finish_reason:'stop'}],
        usage:{prompt_tokens:8,completion_tokens:1,total_tokens:9}};
      const bytes='data: '+JSON.stringify(frame)+'\n\ndata: [DONE]\n\n';
      return Object.assign(Readable.from([Buffer.from(bytes)]),{statusCode:200});
    }
  },evidence,sdk);
  t.after(async()=>{controller.abort();api.close();api.closeAllConnections();await sdk.shutdown();});
  // Record writes at the server boundary. TCP buffering cannot make an
  // early terminal notification appear safe to a reader that disconnects.
  api.prependListener('request',(_,res)=>{
    for(const method of ['write','end']){
      const send=res[method];
      res[method]=function(chunk,...args){
        if(String(chunk).includes('[DONE]'))events.push('done');
        else if(String(chunk).includes('content'))events.push('text');
        return send.call(this,chunk,...args);
      };
    }
  });
  api.listen(0,target.host);
  await once(api,'listening');
  const url='http://'+target.host+':'+api.address().port+target.routes.chat;
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,stream:true,messages:[{role:'user',content:'test'}]})});
  assert.match(await r.text(),/ok[\s\S]*\[DONE\]/);
  assert.deepEqual(events,['text','idle','retain','done']);
});

