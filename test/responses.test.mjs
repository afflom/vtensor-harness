import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAPI,target} from '../src/native/api.mjs';
import {serviceStore} from '../src/native/session.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {nativeHost} from '../src/prism/provider.mjs';
import {product} from '../src/prism/qwen.mjs';
import {history,lower,prefix} from '../src/native/contracts.mjs';
import {output} from '../src/native/output.mjs';

const evidence=Object.fromEntries(target.contracts.flatMap(c=>
  [...(c.all??[]),...Object.values(c.on??{}).flat()].map(k=>[k,true])));
const defaults={temperature:1,top_p:1,frequency_penalty:0,presence_penalty:0};
const request={model:product.id,input:'Calculate'};
const tool={type:'function',name:'read',parameters:{type:'object',properties:{a:{type:'integer'}},required:['a']}};
const frame=(delta,finish_reason=null)=>({choices:[{index:0,finish_reason,delta}]});
const usage={choices:[],usage:{prompt_tokens:7,completion_tokens:2,total_tokens:9,
  prompt_tokens_details:{cached_tokens:3}}};
async function fixture(t,reply){
  const sdk=createTelemetry({serviceName:product.id}), stop=new AbortController();
  const calls=[];
  const api=createAPI({info:{id:product.id,meta:{n_ctx:product.context}},defaults,
    signal:stop.signal,activation:nativeHost(1),async waitIdle(){},
    async send(path,body,signal){
      assert.equal(path,target.routes.chat);
      calls.push(body);
      const parts=await reply(body,signal);
      const bytes=Buffer.from(parts.map(f=>'data: '+JSON.stringify(f)+'\n\n').join('')+'data: [DONE]\n\n');
      return Object.assign(Readable.from([bytes]),{statusCode:200,headers:{'content-type':'text/event-stream'}});
    }},evidence,sdk);
  t.after(async()=>{stop.abort();api.close();api.closeAllConnections();await sdk.shutdown();});
  api.listen(0,target.host);
  await once(api,'listening');
  const origin='http://'+target.host+':'+api.address().port;
  const url=origin+target.routes.responses;
  const post=(body,tail='',authorization='test')=>fetch(url+tail,{method:'POST',headers:{
    'content-type':'application/json',authorization},body:JSON.stringify(body)});
  return {calls,url,post,origin};
}

test('instructions, ordered calls and tool results bind the conversation independently of physical storage',async t=>{
  const {calls,post,url}=await fixture(t,body=>body.tools?[
    frame({tool_calls:[{index:0,id:'c1',function:{name:'read',arguments:'{"a":'}}]}),
    frame({tool_calls:[{index:0,function:{arguments:'1}'}}]}),frame({},'tool_calls'),usage
  ]:[frame({content:'ok'}),frame({},'stop'),usage]);
  const r=await post({...request,tools:[tool],tool_choice:{type:'function',name:'read'},
    instructions:'first only',stream:true,store:true});
  const events=(await r.text()).split('\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
  assert.deepEqual(events.map(e=>e.sequence_number),events.map((_,i)=>i));
  assert.deepEqual(events.map(e=>e.type.slice('response.'.length)),['created','in_progress','output_item.added',
    'function_call_arguments.delta','function_call_arguments.delta','function_call_arguments.done','output_item.done','completed']);
  const result=events.at(-1).response;
  assert.equal(result.usage.input_tokens_details.cached_tokens,3);
  assert.equal(result.output[0].arguments,'{"a":1}');
  assert.equal(calls[0].tool_choice,'required');
  const next={model:product.id,previous_response_id:result.id,
    input:[{type:'function_call_output',call_id:'c1',output:'5'}]};
  assert.equal((await post(next,'','other')).status,404);
  assert.equal((await (await post(next)).json()).output[0].content[0].text,'ok');
  assert.equal(calls[1].messages[0].content,product.systemPrompt);
  assert.equal(calls[1].messages.at(-1).tool_call_id,'c1');
  assert.equal(calls[1].messages.at(-2).tool_calls[0].id,'c1');
  const saved=url+'/'+result.id;
  assert.deepEqual(await (await fetch(saved,{headers:{authorization:'test'}})).json(),result);
  assert.equal((await fetch(saved,{method:'DELETE',headers:{authorization:'test'}})).status,200);
  assert.equal((await post(next)).status,404);
  assert.equal(calls.length,2);
});

test('authenticated compaction survives a provider restart and rejects mutation or a different authority',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'prism-session-'));
  t.after(()=>rm(dir,{recursive:true}));
  const first=await serviceStore(dir);
  const messages=history(request.input),response={id:'resp_1'};
  await first.put('a',response,messages);
  const item={id:'cmp_1',encrypted_content:await first.compact('a','cmp_1',messages)};
  const next=await serviceStore(dir);
  assert.equal((await next.get('a',response.id)).history,prefix(messages));
  assert.equal(await next.get('b',response.id),undefined);
  assert.deepEqual(await next.expand('a',item),messages);
  await assert.rejects(next.expand('b',item));
  await assert.rejects(next.expand('a',{...item,encrypted_content:item.encrypted_content.slice(2)}));
});

test('worker liveness during long prefill never creates synthetic output or repeats partial content',()=>{
  const events=[];
  const send=e=>events.push(structuredClone(e));
  const stream=output(request,lower(request).contract,defaults,send);
  stream.start();
  stream.ping();
  assert.equal(events.at(-1).type,'response.in_progress');
  assert.deepEqual(events.at(-1).response.output,[]);
  stream.chunk(frame({content:'x'}));
  const count=events.length;
  stream.ping();
  assert.equal(events.length,count);
  stream.chunk(frame({},'stop'));
  stream.chunk(usage);
  stream.confirm();
  assert.equal(stream.finish().output[0].content[0].text,'x');
});

test('schema, function namespace and incomplete output cannot be confused with verified results',()=>{
  const q={...request,tools:[{type:'namespace',name:'files',tools:[tool]}]};
  const {body,contract}=lower(q);
  assert.equal(body.tools[0].function.name,'files.read');
  const out=output(q,contract,defaults);
  out.chunk(frame({tool_calls:[{index:0,id:'a',function:{name:'files.read',arguments:'{"a":true}'}}]},'tool_calls'));
  out.chunk(usage);
  assert.throws(()=>out.confirm(),/contract/);
  assert.equal(out.response.output[0].namespace,'files');
  assert.throws(()=>lower({...request,input:[{type:'function_call_output',call_id:'a',output:'ok'}]}));
  assert.throws(()=>lower({...q,tools:[...q.tools,{...tool,name:'files.read'}]}));
  assert.throws(()=>lower({...request,input:[{role:'user',content:[{type:'input_image'}]}]}));
  const json={...request,text:{format:{type:'json_schema',name:'x',schema:tool.parameters}}};
  const partial=output(json,lower(json).contract,defaults);
  partial.chunk(frame({content:'{'},'length'));partial.chunk(usage);partial.confirm();
  assert.equal(partial.finish().incomplete_details.reason,'max_output_tokens');
});

test('live cancellation releases the sequence before a queued Chat client takes ownership',async t=>{
  const entered=Promise.withResolvers();
  const {post,origin,calls}=await fixture(t,async(body,signal)=>{
    if(body.messages.at(-1).content==='Calculate'){
      entered.resolve();
      await once(signal,'abort');
      signal.throwIfAborted();
    }
    return [frame({content:'ok'}),frame({},'stop'),usage];
  });
  const response=await post({...request,stream:true});
  const reader=response.body.getReader();
  const id=JSON.parse(new TextDecoder().decode((await reader.read()).value).split('data: ')[1].split('\n')[0]).response.id;
  await entered.promise;
  const queued=fetch(origin+target.routes.chat,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model:product.id,stream:true,messages:[{role:'user',content:'next'}]})});
  assert.equal((await post({},'/'+id+'/cancel','different')).status,404);
  assert.equal((await (await post({},'/'+id+'/cancel')).json()).status,'cancelled');
  assert.match(await (await queued).text(),/DONE/);
  assert.equal(calls.length,2);
});
