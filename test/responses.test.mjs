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
async function fixture(t,reply,erase=id=>({id_slot:id,n_erased:7})){
  const sdk=createTelemetry({serviceName:product.id}), stop=new AbortController();
  const calls=[],retirements=[];
  const api=createAPI({info:{id:product.id,meta:{n_ctx:product.context}},defaults,
    signal:stop.signal,activation:nativeHost(1),async waitIdle(){},
    async send(path,body,signal){
      if(path.startsWith('/slots')){
        const id=7;
        const listing=path==='/slots';
        if(!listing){
          assert.equal(path,'/slots/'+id+'?action=erase');
          assert.deepEqual(body,{});
          retirements.push(calls.length);
        }
        return Object.assign([Buffer.from(JSON.stringify(listing?[{id}]:erase(id)))],{statusCode:200});
      }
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
  return {calls,url,post,origin,sdk,retirements};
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

test('socket admission returns a status, accepts stream and preserves a parent across failed forks',async t=>{
  const {calls,url,post}=await fixture(t,()=>[frame({content:'ok'}),frame({},'stop'),usage]);
  const socket=new WebSocket(url.replace('http:','ws:'));
  t.after(()=>socket.close());
  const pending=new Map();
  socket.onmessage=({data})=>{
    const event=JSON.parse(data);
    if(['error','response.completed','response.failed'].includes(event.type))
      pending.get(event.stream_id).resolve(event);
  };
  await once(socket,'open');
  function send(stream_id,fields={}){
    const wait=Promise.withResolvers();
    pending.set(stream_id,wait);
    socket.send(JSON.stringify({type:'response.create',...request,stream:true,stream_id,...fields}));
    return wait.promise;
  }
  const parent=await send('origin');
  const previous_response_id=parent.response.id;
  const denied=await send('origin',{previous_response_id,tools:[{type:'undeclared'}]});
  assert.equal(denied.status,400);
  assert.equal(denied.error.param,'tools');
  const fork=await send('fork',{previous_response_id,input:'branch'});
  const sibling=await send('origin',{previous_response_id,input:'original'});
  assert.notEqual(fork.response.id,sibling.response.id);
  assert.deepEqual(calls.slice(1).map(b=>b.messages.slice(-3).map(m=>m.content)),
    [['Calculate','ok','branch'],['Calculate','ok','original']]);
  const invalid=await send(undefined,{stream:'invalid'});
  assert.equal(invalid.error.param,'stream');
  assert.equal((await post({...request,stream_id:'x'})).status,400);
  assert.equal(calls.length,3);
});

test('independent socket streams reach admission concurrently and each predecessor remains ordered',async t=>{
  const blocked=Promise.withResolvers(),started=Promise.withResolvers();
  const {url}=await fixture(t,async()=>{
    started.resolve();
    await blocked.promise;
    return [frame({content:'ok'}),frame({},'stop'),usage];
  });
  const socket=new WebSocket(url.replace('http:','ws:'));
  t.after(()=>{blocked.resolve();socket.close();});
  await once(socket,'open');
  const events=[],fast=Promise.withResolvers(),last=Promise.withResolvers();
  socket.onmessage=({data})=>{
    const e=JSON.parse(data);
    if(e.type==='error'||e.type==='response.completed'){
      events.push([e.stream_id,e.type]);
      if(e.stream_id==='b')fast.resolve();
      if(e.stream_id==='a'&&e.type==='error')last.resolve();
    }
  };
  const send=(stream_id,input)=>socket.send(JSON.stringify({type:'response.create',...request,stream_id,input}));
  send('a','held');
  await started.promise;
  send('a',null);
  send('b',null);
  await fast.promise;
  assert.deepEqual(events,[['b','error']]);
  blocked.resolve();
  await last.promise;
  assert.deepEqual(events.slice(1),[['a','response.completed'],['a','error']]);
});

test('Chat validates terminal proposals before publishing JSON and reports just the witnessed scope',async t=>{
  const sdk=createTelemetry({serviceName:product.id}),stop=new AbortController();
  let pending;
  const api=createAPI({info:{id:product.id,meta:{n_ctx:product.context}},defaults,
    signal:stop.signal,activation:nativeHost(1),async waitIdle(){},
    async send(path){
      if(path==='/slots')return Object.assign([Buffer.from('[{"id":7}]')],{statusCode:200});
      if(path==='/slots/7?action=erase')return Object.assign([Buffer.from('{"id_slot":7,"n_erased":0}')],{statusCode:200});
      const raw=Buffer.from(JSON.stringify({choices:[pending],usage:usage.usage}));
      return Object.assign(Readable.from([raw]),{statusCode:200,headers:{'content-type':'application/json'}});
    }},evidence,sdk);
  t.after(async()=>{stop.abort();api.close();api.closeAllConnections();await sdk.shutdown();});
  api.listen(0,target.host);await once(api,'listening');
  const url='http://'+target.host+':'+api.address().port+target.routes.chat;
  const {type,...fn}=tool;
  const effect={tools:[{type,function:fn}],tool_choice:'required'};
  const format={response_format:{type:'json_schema',json_schema:{name:'record',schema:fn.parameters}}};
  const call=(args,id='first')=>({type:'function',id,function:{name:'read',arguments:args}});
  async function submit(options,message,finish_reason='stop'){
    pending={index:0,message,finish_reason};
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({model:product.id,messages:[{role:'user',content:'private context'}],...options})});
    return {status:r.status,result:await r.json()};
  }
  for(const [options,message,reason] of [
    [format,{content:'{"a":"private value"}'}],
    [effect,{content:'missing'}],
    [effect,{tool_calls:[call('{"a":false}')]},'tool_calls'],
    [effect,{tool_calls:[call('{"a":1}'),call('{"a":2}')]},'tool_calls'],
    [{},{tool_calls:[call('{"a":1}')]},'tool_calls']
  ]){
    const {status,result}=await submit(options,message,reason);
    assert.equal(status,502);
    assert.ok(result.error&&!result.choices);
  }
  assert.equal((await submit(format,{content:'{"a":123}'})).status,200);
  assert.equal((await submit(effect,{tool_calls:[call('{"a":123}')]},'tool_calls')).status,200);
  assert.equal((await submit(format,{content:'{'},'length')).status,200);
  const {spans}=await sdk.snapshot();
  const proofs=spans.map(s=>s.attributes).filter(a=>a['prism.answer.state']);
  assert.deepEqual(proofs.slice(-3).map(a=>[a['prism.answer.scope'],a['prism.answer.state']]),
    [['json_schema','Settled'],['function_arguments','Settled'],['incomplete','Completed']]);
  assert.ok(proofs.slice(0,5).every(a=>a['prism.answer.state']==='Rejected'));
  assert.doesNotMatch(JSON.stringify(spans),/private context|private value/);
});

test('a live sequence can reuse only the last confirmed authority',async t=>{
  const {post,calls,retirements,sdk}=await fixture(t,()=>[frame({content:'ok'}),frame({},'stop'),usage]);
  for(const owner of ['first','first','other','other','first']){
    const r=await post(request,'',owner);
    assert.equal(r.status,200);
    await r.json();
  }
  const {spans}=await sdk.snapshot();
  const retired=spans.filter(s=>s.name==='prism.continuation.retire');
  assert.deepEqual(retired.map(s=>s.attributes['vtensor.continuation.positions']),[7,7]);
  assert.deepEqual(retirements,[2,4]);
  assert.ok(calls.every(body=>body.cache_prompt!==false));
});

test('an incoming cache refusal is preserved and never publishes a successor',async t=>{
  const {origin,calls,retirements}=await fixture(t,()=>[frame({content:'ok'}),frame({},'stop'),usage]);
  for(const [authorization,cache_prompt] of [['a',true],['b',false],['b',true],['b',true]]){
    const result=await fetch(origin+target.routes.chat,{method:'POST',headers:{'content-type':'application/json',authorization},
      body:JSON.stringify({model:product.id,stream:true,cache_prompt,messages:[{role:'user',content:'next'}]})});
    assert.match(await result.text(),/DONE/);
  }
  assert.deepEqual(calls.map(body=>body.cache_prompt),[true,false,true,true]);
  assert.deepEqual(retirements,[1,2]);
});

test('an unconfirmed erase fences both authorities until the queue proves retirement',async t=>{
  let attempts=0;
  const {post,calls,retirements}=await fixture(t,()=>[frame({content:'ok'}),frame({},'stop'),usage],
    id=>[ {id_slot:id+1,n_erased:1}, {id_slot:id,n_erased:-1}, {id_slot:id,n_erased:0} ][attempts++]);
  for(const [owner,ok] of [['a',true],['b',false],['a',false],['b',true],['b',true]]){
    const result=await post(request,'',owner);
    assert.equal(result.ok,ok);
    await result.text();
  }
  assert.equal(calls.length,3);
  assert.deepEqual(retirements,[1,1,1]);
});

test('Chat and Responses deliveries compose over one equivalent in-flight computation',async t=>{
  const ready=Promise.withResolvers(),gate=Promise.withResolvers();
  const {origin,post,calls}=await fixture(t,async()=>{
    ready.resolve();
    await gate.promise;
    return [{...frame({content:'Seven'}),id:'worker'},frame({},'stop'),usage];
  });
  t.after(()=>gate.resolve());
  const chat=fetch(origin+target.routes.chat,{method:'POST',headers:{authorization:'test','content-type':'application/json'},
    body:JSON.stringify({messages:[{role:'user',content:request.input}],model:product.id,temperature:0,stream:true})});
  await ready.promise;
  const reply=await post({...request,stream:true,temperature:0});
  const state=await (await fetch(origin+target.routes.health)).json();
  gate.resolve();
  const [a,b]=await Promise.all([chat.then(r=>r.text()),reply.text()]);
  assert.match(a,/Seven/);
  assert.match(b,/Seven/);
  assert.equal(calls.length,1);
  assert.equal(state.queued,0);
  assert.doesNotMatch(a,/"id":"worker"/);
});

test('shared tool proposals bind independent call IDs, verifiers and stored successors',async t=>{
  const ready=Promise.withResolvers(),gate=Promise.withResolvers();
  const {post,origin,calls,sdk}=await fixture(t,async body=>{
    if(body.messages.at(-1).role==='tool')
      return [frame({content:body.messages.at(-1).content}),frame({},'stop'),usage];
    ready.resolve();
    await gate.promise;
    return [
      frame({tool_calls:[{index:0,id:'physical',function:{name:'read',arguments:'{"a":'}}]}),
      frame({tool_calls:[{index:0,id:'physical',function:{arguments:'1}'}}]}),
      frame({},'tool_calls'),usage
    ];
  });
  t.after(()=>gate.resolve());
  const ask=()=>post({...request,stream:true,store:true,temperature:0,tools:[tool],tool_choice:'required'});
  const a=await ask();
  await ready.promise;
  const b=await ask();
  const status=await (await fetch(origin+target.routes.health)).json();
  gate.resolve();
  assert.equal(status.queued,0);
  const read=async r=>JSON.parse((await r.text()).trim().split('\n').at(-1).slice(6)).response;
  const [x,y]=await Promise.all([read(a),read(b)]);
  assert.equal(calls.length,1);
  assert.notEqual(x.id,y.id);
  const [p,q]=[x,y].map(r=>r.output[0]);
  assert.equal(p.arguments,q.arguments);
  assert.equal(p.arguments,'{"a":1}');
  assert.notEqual(p.call_id,q.call_id);
  assert.notEqual(p.id,q.id);
  const spans=(await sdk.snapshot()).spans;
  assert.equal(spans.filter(s=>s.name==='gen_ai.inference').length,1);
  const receipt=spans.find(s=>s.name==='prism.demand.join').attributes;
  assert.equal(receipt['prism.delivery.calls'],1);
  assert.equal(receipt['prism.answer.state'],'Settled');
  assert.equal(receipt['prism.shared.prefill_tokens'],4);
  assert.equal(receipt['prism.shared.generated_tokens'],2);
  assert.doesNotMatch(JSON.stringify(spans),/physical|Calculate|call_/);
  const next=(r,call,output)=>post({model:product.id,previous_response_id:r.id,
    input:[{type:'function_call_output',call_id:call.call_id,output}]});
  assert.equal((await next(x,q,'crossed')).status,400);
  assert.equal(calls.length,1);
  for(const [r,call,value] of [[x,p,'left'],[y,q,'right']]){
    const result=await (await next(r,call,value)).json();
    assert.equal(result.output[0].content[0].text,value);
    assert.equal(calls.at(-1).messages.at(-2).tool_calls[0].id,call.call_id);
  }
});

test('end-user and cache partitions also scope live operand reuse',async t=>{
  const {post,calls,retirements}=await fixture(t,()=>[frame({content:'ok'}),frame({},'stop'),usage]);
  for(const partition of [{user:'a'},{user:'a'},{user:'b'},{safety_identifier:'b'},{prompt_cache_key:'b'},{}])
    assert.equal((await post({...request,...partition})).status,200);
  assert.deepEqual(retirements,[2,3,4,5]);
  assert.ok(calls.every(body=>body.cache_prompt!==false));
});

test('a shared malformed proposal cannot settle or persist for either subscriber',async t=>{
  const gate=Promise.withResolvers();
  const {post,calls,url}=await fixture(t,async()=>{
    await gate.promise;
    return [
      frame({tool_calls:[{index:0,id:'upstream',function:{name:'read',arguments:'{"a":false}'}}]}),
      frame({},'tool_calls'),usage
    ];
  });
  t.after(()=>gate.resolve());
  const ask=()=>post({...request,stream:true,store:true,temperature:0,tools:[tool],tool_choice:'required'});
  const a=await ask(),b=await ask();
  gate.resolve();
  for(const r of [a,b]){
    const events=(await r.text()).split('\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
    assert.equal(events.at(-1).type,'response.failed');
    assert.equal(events.some(e=>e.type==='response.completed'),false);
    const key=events[0].response.id;
    assert.equal((await fetch(url+'/'+key,{headers:{authorization:'test'}})).status,404);
  }
  assert.equal(calls.length,1);
});

test('a change in proposed effects or safety identity cannot join a live sequence',async t=>{
  const gate=Promise.withResolvers();
  const {post,calls,origin}=await fixture(t,async()=>{
    await gate.promise;
    return [frame({content:'ok'}),frame({},'stop'),usage];
  });
  t.after(()=>gate.resolve());
  const ask=change=>post({...request,stream:true,temperature:0,tools:[tool],...change});
  const replies=await Promise.all([ask({}),ask({tools:[{...tool,name:'other'}]}),
    ask({safety_identifier:'different'}),ask({tool_choice:'none'})]);
  const status=await (await fetch(origin+target.routes.health)).json();
  gate.resolve();
  assert.equal(status.queued,replies.length-1);
  await Promise.all(replies.map(r=>r.text()));
  assert.equal(calls.length,replies.length);
});
