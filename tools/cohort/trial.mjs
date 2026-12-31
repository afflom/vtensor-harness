// Separate ephemeral service. Only public fixtures enter the numerical trial.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {target} from '../../src/native/api.mjs';
import {product} from '../../src/prism/qwen.mjs';
import {identity} from '../../src/prism/intent.mjs';
const binary=resolve(process.argv[2]);
const probe=createServer();
probe.listen(0,target.host);
await once(probe,'listening');
const {port}=probe.address();
await new Promise(done=>probe.close(done));
const host='http://'+target.host+':'+port;
const start=performance.now();
const proc=spawn(binary,['--port',String(port)],{stdio:['ignore','ignore','pipe'],
  env:{...process.env,RUNTIME_DIRECTORY:'',OTEL_EXPORTER_OTLP_ENDPOINT:''}});
const exited=once(proc,'exit');
const health=async()=>await (await fetch(host+target.routes.health)).json();
const user=content=>({role:'user',content});
async function sample(messages,cache_prompt){
  const body={messages,cache_prompt,model:product.id,temperature:0,logprobs:true,
    top_logprobs:1,max_completion_tokens:1};
  const t=performance.now();
  const response=await fetch(host+target.routes.chat,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,200,JSON.stringify(result.error));
  const {timings:{cache_n:cached,prompt_n:fresh,prompt_ms:prefill},choices:[choice]}=result;
  assert.ok(choice.logprobs?.content?.length);
  const row={input:identity(messages),cached,fresh,prefill,ms:performance.now()-t,
    visible:choice.message.content,score:identity(choice.logprobs)};
  console.error(JSON.stringify(row));
  return row;
}
try{
  await new Promise((ready,reject)=>{
    createInterface({input:proc.stderr}).on('line',line=>{
      console.error(line);
      if(line.endsWith(' ready at '+host+'/v1'))ready();
    });
    exited.then(()=>reject(Error('API exited')),reject);
  });
  const readyMs=performance.now()-start;
  const {modelKappa,weights}=await health();
  const messages=[user('What is 5 + 2? Only the digit.')];
  const root=await sample(messages,true);
  const branches=['What is 2 + 6? Only the digit.','What is 1 + 2? Only the digit.'].map(q=>
    [...messages,{role:'assistant',content:root.visible},user(q)]);
  const t=performance.now();
  const pair=Promise.all(branches.map(m=>sample(m,true)));
  let active=true,parallel=0;
  const monitor=async()=>{
    while(active){
      const {sequences}=await health();
      parallel=Math.max(parallel,sequences.filter(s=>s.workers>0).length);
      await new Promise(done=>setTimeout(done,250));
    }
  };
  const observation=monitor();
  const joined=await pair.finally(()=>{active=false;});
  const elapsedMs=performance.now()-t;
  await observation;
  const independent=[];
  for(const messages of branches)independent.push(await sample(messages,false));
  const executableSha256=createHash('sha256').update(readFileSync(binary)).digest('hex');
  console.log(JSON.stringify({modelKappa,weights,executableSha256,readyMs,root,parallel,joined,elapsedMs,independent},null,2));
  assert.equal(parallel,branches.length);
  for(const [i,row] of joined.entries()){
    const fresh=independent[i];
    assert.equal(fresh.cached,0);
    assert.equal(row.cached+row.fresh,fresh.fresh);
    assert.equal(row.visible,fresh.visible);
    assert.equal(row.score,fresh.score);
  }
}finally{
  proc.kill('SIGTERM');
  await exited;
}
