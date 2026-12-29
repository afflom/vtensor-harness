// Protocol-only probe. An isolated OpenCode process talks to the production
// Chat API with a delayed, instrumented worker fixture. No weights or user data.
import {createAPI,target} from '../src/native/api.mjs';
import {nativeHost} from '../src/prism/provider.mjs';
import {product} from '../src/prism/qwen.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';

const latency=Number(process.argv[2]);
assert(Number.isFinite(latency)&&latency>0,'Pass the simulated private idle delay in ms');
const facts=Object.fromEntries(target.contracts.flatMap(c=>
  [...(c.all??[]),...Object.values(c.on??{}).flat()].map(k=>[k,true])));
const sdk=createTelemetry({serviceName:product.id});
const controller=new AbortController();
let current,previous;
const records=[];
const server=createAPI({
  signal:controller.signal,activation:nativeHost(1),info:{id:product.id,meta:{n_ctx:product.context}},
  transfer:{
    async begin(body,context){
      const entry={tools:body.tools?.length, messages:context.messages.length,
        sameTemplate:previous?.template===context.template,
        extendsPrefix:!!previous&&context.ancestor(previous.messages.length)===previous.head.key,
        events:[]};
      records.push(entry);
      current=entry.events;
      previous=context;
      return ()=>entry.events.push('retain');
    }
  },
  async waitIdle(){await delay(latency);current.push('idle');},
  async send(path,body,signal){
    assert.equal(path,target.routes.chat);
    const events=current;
    signal.addEventListener('abort',()=>events.push('cancel'),{once:true});
    const frame={id:'fixture',object:'chat.completion.chunk',created:1,model:product.id};
    const frames=[
      {choices:[{index:0,delta:{role:'assistant',content:'ack'},finish_reason:null}]},
      {choices:[{index:0,delta:{},finish_reason:'stop'}]},
      {choices:[],usage:{prompt_tokens:8,completion_tokens:1,total_tokens:9}}
    ];
    const wire=frames.map(f=>'data: '+JSON.stringify({...frame,...f})+'\n\n').join('')+'data: [DONE]\n\n';
    return Object.assign(Readable.from([Buffer.from(wire)]),{statusCode:200});
  }
},facts,sdk);
const dir=mkdtempSync(join(tmpdir(),'prism-chat-protocol-'));
try{
  server.listen(0,target.host);
  await once(server,'listening');
  const config=JSON.parse(execFileSync(process.execPath,['tools/opencode.mjs']));
  const settings=config.providers[product.id].settings;
  const url=new URL(settings.baseURL);
  url.port=server.address().port;
  settings.baseURL=url.href;
  const env={PATH:process.env.PATH,HOME:dir,OPENCODE_DISABLE_AUTOUPDATE:'true'};
  for(const key of ['OPENCODE_CONFIG','OPENCODE_CONFIG_DIR','OPENCODE_CONFIG_CONTENT'])delete env[key];
  for(const key of ['CONFIG','STATE','CACHE','DATA']){
    env['XDG_'+key+'_HOME']=join(dir,key);
    mkdirSync(join(dir,key));
  }
  mkdirSync(join(env.XDG_CONFIG_HOME,'opencode'));
  writeFileSync(join(env.XDG_CONFIG_HOME,'opencode','opencode.json'),JSON.stringify(config));
  let session;
  for(const prompt of ['Acknowledge this message.','Acknowledge again.']){
    const args=['run','--standalone','--format','json',
      ...(session?['--session',session]:['--title','Chat protocol fixture']),prompt];
    const client=spawn('opencode',args,{cwd:dir,env,stdio:['ignore','pipe','inherit']});
    const exit=once(client,'close');
    let text='';
    for await(const line of createInterface({input:client.stdout})){
      const event=JSON.parse(line);
      if(event.type==='text'){
        session??=event.sessionID;
        assert(session&&session===event.sessionID);
        text+=event.part.text;
      }
    }
    assert.equal((await exit)[0],0);
    await server.join();
    assert.equal(text.trim(),'ack');
    console.log(JSON.stringify({fixture:true,latency,turn:records.length,...records.at(-1)}));
    assert.deepEqual(records.at(-1).events,['idle','retain'],'Client lost its continuation');
  }
  assert.equal(records.length,2);
  assert(records.at(-1).extendsPrefix);
  for(const r of records){
    assert(r.tools>0);
    assert.deepEqual(r.events,['idle','retain']);
  }
}finally{
  controller.abort();
  server.close();
  server.closeAllConnections();
  await sdk.shutdown();
  rmSync(dir,{recursive:true,force:true});
}
