import { nativeHost } from '../src/prism/provider.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { acquire } from '../src/native/cache.mjs';
import { createAPI, target } from '../src/native/api.mjs';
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

test('loopback API preserves a complete prompt, serializes requests, and accounts for JSON and SSE', async t => {
  const sdk = createTelemetry({serviceName:product.id});
  const controller = new AbortController();
  const info = {id:product.id, meta:{n_ctx:product.context}};
  const calls = [];
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const api = createAPI({info,activation:nativeHost(3),signal:controller.signal,async send(path,body) {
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
    assert.equal(body.messages[0].content,product.systemPrompt);
    assert.equal(body.messages[1].content,content);
  }
  assert.equal((await health()).busy,false);
  const {spans} = await sdk.snapshot();
  assert.equal(spans.filter(s=>s.attributes['gen_ai.usage.output_tokens']===1).length,2);
  assert.ok(!JSON.stringify(spans).includes('private private'));
});
