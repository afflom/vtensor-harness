import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createTelemetry} from '../src/telemetry.mjs';
import {nativeHost} from '../src/prism/provider.mjs';
import {createAPI,target} from '../src/native/api.mjs';
import {product} from '../src/prism/qwen.mjs';
import {executions,collectExecutions,verifyAnswers,assess,qualifySession} from '../tools/opencode-report.mjs';

test('streaming Chat measures physical usage once through the actual OTLP exporter',async t=>{
  const spans=[],traces=[];
  const collector=createServer(async(req,res)=>{
    let data='';
    for await(const bytes of req)data+=bytes;
    const packet=JSON.parse(data);
    collectExecutions(packet,traces);
    for(const resource of packet.resourceSpans??[])
      for(const scope of resource.scopeSpans)spans.push(...scope.spans);
    res.writeHead(200,{'content-type':'application/json'}).end('{}');
  });
  collector.listen(0,target.host);
  await once(collector,'listening');
  const endpoint='http://'+target.host+':'+collector.address().port;
  const sdk=createTelemetry({serviceName:product.id,endpoint});
  const controller=new AbortController();
  const facts=Object.fromEntries(target.contracts.flatMap(c=>
    [...(c.all??[]),...Object.values(c.on??{}).flat()].map(k=>[k,true])));
  const api=createAPI({
    signal:controller.signal,activation:nativeHost(1),info:{meta:{n_ctx:product.context}},
    async waitIdle(){},
    async send(){
      const frame={choices:[{delta:{content:'ok'},finish_reason:'stop'}],
        usage:{prompt_tokens:8,completion_tokens:1,total_tokens:9,prompt_tokens_details:{cached_tokens:6}}};
      const bytes='data: '+JSON.stringify(frame)+'\n\ndata: [DONE]\n\n';
      return Object.assign(Readable.from([Buffer.from(bytes)]),{statusCode:200});
    }
  },facts,sdk);
  t.after(async()=>{
    controller.abort();api.close();api.closeAllConnections();
    await sdk.shutdown();collector.close();
  });
  api.listen(0,target.host);
  await once(api,'listening');
  const url='http://'+target.host+':'+api.address().port+target.routes.chat;
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,stream:true,messages:[{role:'user',content:'test'}]})});
  assert.match(await r.text(),/ok[\s\S]*\[DONE\]/);
  await sdk.flush();
  const delivery=spans.filter(s=>s.name==='gen_ai.chat');
  assert(delivery.length);
  collectExecutions({resourceSpans:[{scopeSpans:[{spans:delivery}]}]},traces);
  assert.throws(()=>executions([]),/No inference receipts/);
  const usage=executions(traces);
  assert.equal(usage.length,1);
  const [{firstVisibleSeconds,...counts}]=usage;
  assert(firstVisibleSeconds>0);
  assert.deepEqual(counts,{prompt:8,prefill:2,cached:6,output:1,outcome:'ok'});
  assert.throws(()=>executions([...traces,...traces]),/Duplicate/);
  const partial=structuredClone(spans.find(s=>s.name==='gen_ai.inference'));
  partial.attributes=partial.attributes.filter(a=>a.key!=='vtensor.compute.cached_tokens');
  assert.throws(()=>executions([partial]),/cached_tokens/);
  const invalid={turns:[]};
  assert.throws(()=>qualifySession(invalid,traces),AggregateError);
  assert.deepEqual(invalid.usage,usage);
});

import observed from '../prism/opencode-0.7.48.json' with {type:'json'};
test('the original OpenCode answers pass independently of incomplete usage evidence',()=>{
  assert.deepEqual(verifyAnswers(observed.turns),{format:['json','json'],jsonOnly:true});
  assert.throws(()=>assess(observed));
  const changed=structuredClone(observed.turns);
  changed[1].text=changed[0].text;
  assert.throws(()=>verifyAnswers(changed));
});

test('a JSON-only obligation refuses Markdown even when the values are exact',()=>{
  const result=structuredClone({turns:observed.turns});
  assert.throws(()=>qualifySession(result,[]),AggregateError);
  assert(result.answers.jsonOnly);
  for(const turn of result.turns)turn.text='`'+turn.text+'`';
  assert.throws(()=>qualifySession(result,[]),e=>e.errors.length===2);
  assert.deepEqual(result.answers,{format:['inline-code','inline-code'],jsonOnly:false});
});
