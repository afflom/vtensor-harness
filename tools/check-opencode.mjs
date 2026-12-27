// Exercise the real installed CLI against an isolated copy of the generated
// provider config. Keep its session, server and OTLP collector local.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {assess} from './opencode-report.mjs';
import {target} from '../src/native/api.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';

const executable=resolve(process.argv[2]);
const title=process.argv[3];
const config=JSON.parse(execFileSync(process.execPath,['tools/opencode.mjs']));
const isolates=mkdtempSync(join(tmpdir(),'prism-opencode-'));
const env={...process.env,OPENCODE_DISABLE_AUTOUPDATE:'true'};
for(const key of ['OPENCODE_CONFIG','OPENCODE_CONFIG_DIR','OPENCODE_CONFIG_CONTENT'])
  delete env[key];
for(const key of ['CONFIG','STATE','CACHE','DATA']){
  const dir=join(isolates,key);
  mkdirSync(dir);
  env['XDG_'+key+'_HOME']=dir;
}
const folder=join(env.XDG_CONFIG_HOME,'opencode');
mkdirSync(folder);
const traces=[];
const collector=createServer(async(req,res)=>{
  let data='';
  for await (const chunk of req) data+=chunk;
  for(const resource of JSON.parse(data).resourceSpans??[])
    for(const scope of resource.scopeSpans)
      for(const span of scope.spans)
        if(span.name==='gen_ai.chat') traces.push(span);
  res.writeHead(200,{'content-type':'application/json'}).end('{}');
});
const listen=async server=>{
  server.listen(0,target.host);
  await once(server,'listening');
  return server.address().port;
};
const portServer=createServer();
const port=await listen(portServer);
await new Promise(done=>portServer.close(done));
const origin='http://'+target.host+':'+port;
const settings=config.providers[product.id].settings;
const endpoint=new URL(settings.baseURL);
endpoint.port=port;
settings.baseURL=endpoint.href;
writeFileSync(join(folder,'opencode.json'),JSON.stringify(config));
const otlp='http://'+target.host+':'+await listen(collector);
const api=spawn(executable,['--port',String(port)],{stdio:['ignore','ignore','pipe'],
  env:{...process.env,OTEL_EXPORTER_OTLP_ENDPOINT:otlp}});
const exited=once(api,'exit');
let session;
const turns=[];
async function send(prompt) {
  const args=['run','--standalone','--format','json'];
  if(session)args.push('--session',session);
  else if(title)args.push('--title',title);
  const start=performance.now();
  const child=spawn('opencode',[...args,prompt],{env,cwd:isolates,stdio:['ignore','pipe','inherit']});
  const completed=once(child,'exit');
  let text='',firstMs;
  for await(const line of createInterface({input:child.stdout})){
    const event=JSON.parse(line);
    if(event.type==='error')console.error(line);
    if(event.type!=='text')continue;
    session??=event.sessionID;
    assert.ok(session && event.sessionID===session);
    text+=event.part.text;
    if(text.trim())firstMs??=performance.now()-start;
  }
  const [code]=await completed;
  assert.equal(code,0);
  const totalMs=performance.now()-start;
  assert.ok(text.trim());
  console.error('Visible OpenCode text',text);
  turns.push({prompt,text,firstMs,totalMs});
}
try {
  await new Promise((ready,reject)=>{
    createInterface({input:api.stderr}).on('line',line=>{
      console.error(line);
      if(line.endsWith(' ready at '+settings.baseURL)) ready();
    });
    exited.then(()=>reject(Error('API startup failed')),reject);
  });
  const health=await (await fetch(origin+target.routes.health)).json();
  assert.equal(health.modelKappa,modelKappa);
  assert.equal(health.weights,product.root);
  await send('What does [3,5,8].map(x => x + 2) return in JavaScript? JSON array only.');
  await send('Double each value in your previous answer. JSON array only.');
} finally {
  api.kill('SIGTERM');
  await exited;
  collector.close();
  rmSync(isolates,{recursive:true,force:true});
}
const usage=traces.map(span=>{
  const data=Object.fromEntries(span.attributes.map(({key,value})=>[key,Object.values(value)[0]]));
  return {outcome:data['vtensor.outcome'],prompt:Number(data['gen_ai.usage.input_tokens']),
    output:Number(data['gen_ai.usage.output_tokens']),cached:Number(data['vtensor.compute.cached_tokens']),
    prefill:Number(data['vtensor.compute.prefill_tokens']),
    firstVisibleSeconds:Number(data['vtensor.compute.first_visible_content_seconds'])};
});
const result={modelKappa,weights:product.root,title,turns,usage};
console.log(JSON.stringify(result,null,2));
console.error('OpenCode results',assess(result));
