// Two standalone APIs, with distinct worker processes and a simulated
// private systemd runtime. No access to the installed user's conversations.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createInterface} from 'node:readline';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFileSync,mkdtempSync,rmSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {product,prepareChat} from '../src/prism/qwen.mjs';
import {target} from '../src/native/api.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';

const binary=resolve('.local',product.id);
const probe=createServer();
probe.listen(0,target.host);
await once(probe,'listening');
const port=probe.address().port;
await new Promise(done=>probe.close(done));
const dir=mkdtempSync(join(tmpdir(),'prism-reload-'));
const unit=join(dir,product.id);
const env={...process.env,XDG_RUNTIME_DIR:dir,RUNTIME_DIRECTORY:unit};
const host='http://'+target.host+':'+port;
const messages=[{role:'user',content:'Python, what is len([4,4,6,9])? Reply with the digit alone.'}];
const evidence={modelKappa,weights:product.root,executableSha256:createHash('sha256').update(readFileSync(binary)).digest('hex')};
async function chat(reload,stream=false){
  mkdirSync(unit,{mode:0o700,recursive:true});
  const started=performance.now();
  const proc=spawn(binary,['--port',String(port)],{env,stdio:['ignore','ignore','pipe']});
  const exited=once(proc,'exit');
  let ok=false;
  try{
    await new Promise((ready,reject)=>{
      createInterface({input:proc.stderr}).on('line',line=>{
        console.error(line);
        if(line.endsWith(' ready at '+host+'/v1'))ready();
      });
      exited.then(()=>reject(Error('API startup failed')),reject);
    });
    const startupMs=performance.now()-started;
    const health=await (await fetch(host+target.routes.health)).json();
    assert.equal(health.modelKappa,modelKappa);
    const body={model:product.id,messages,stream,temperature:0,logprobs:true,top_logprobs:1};
    const start=performance.now();
    const response=await fetch(host+target.routes.chat,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal(response.status,200);
    let sample;
    if(stream){
      // Leave at the public terminal marker. No extra health request or
      // wait for a socket to close may be needed to preserve the claim.
      let answer='',rest='',reason,usage,done=false;
      const content=[];
      read:for await(const text of response.body.pipeThrough(new TextDecoderStream())){
        const frames=(rest+text).split('\n');
        rest=frames.pop();
        for(const line of frames){
          if(!line.startsWith('data: '))continue;
          const data=line.slice(6).trim();
          if(data==='[DONE]'){done=true;break read;}
          const frame=JSON.parse(data),choice=frame.choices?.[0];
          if(choice?.delta?.content)answer+=choice.delta.content;
          if(choice?.logprobs?.content)content.push(...choice.logprobs.content);
          if(choice?.finish_reason)reason=choice.finish_reason;
          if(frame.usage)usage=frame.usage;
        }
      }
      assert.ok(done&&content.length);
      assert.equal(reason,'stop');
      const cached=usage.prompt_tokens_details.cached_tokens;
      sample={answer,scores:identity(content),cached,fresh:usage.prompt_tokens-cached,
        generated:usage.completion_tokens,usage,startupMs,elapsedMs:performance.now()-start,terminal:'[DONE]'};
    }else{
      const reply=await response.json();
      const choice=reply.choices[0];
      assert.equal(choice.finish_reason,'stop');
      assert.ok(choice.logprobs.content.length);
      sample={answer:choice.message.content,scores:identity(choice.logprobs.content),
        cached:reply.timings.cache_n,fresh:reply.timings.prompt_n,generated:reply.timings.predicted_n,
        usage:reply.usage,startupMs,elapsedMs:performance.now()-start};
    }
    console.error('served',JSON.stringify(sample));
    ok=true;
    return sample;
  }finally{
    proc.kill(reload&&ok?'SIGUSR2':'SIGTERM');
    const [code]=await exited;
    // RuntimeDirectoryPreserve=restart retains the private directory
    // across a managed restart. The test root is removed after the trial.
    if(ok)assert.equal(code,0);
  }
}
try{
  evidence.first=await chat(true);
  const handoff=join(unit,'sequences-'+port);
  const files=readdirSync(handoff).filter(name=>name.startsWith('state-')&&name.endsWith('.json'));
  assert.equal(files.length,1);
  const receipt=JSON.parse(readFileSync(join(handoff,files[0])));
  assert.equal(files[0],'state-'+identity(receipt).split(':')[1]+'.json');
  const admitted={messages:structuredClone(messages)};
  prepareChat(admitted);
  // Reconstruct independently from the actual bytes. The same messages
  // under a different template or request authority cannot name this fork.
  const owner=identity({model:product.root,bearer:null,project:null,organization:null});
  let parent=identity({owner,weights:product.root,tools:[],options:admitted.chat_template_kwargs,
    choice:null,parallel:null,effort:null});
  for(const [position,message] of admitted.messages.entries()){
    const encoding=kappa(Buffer.from(JSON.stringify(message)));
    parent=identity({parent,message:identity({owner,encoding})});
    if(position===0)assert.equal(receipt.root,parent);
  }
  assert.equal(receipt.history,parent);
  evidence.saved=receipt;
  messages.push({role:'assistant',content:evidence.first.answer},{role:'user',content:'Now convert that list to a set. Length? Digit alone.'});
  evidence.next=await chat(false);
  assert.equal(evidence.next.cached,receipt.positions);
  assert.equal(evidence.next.usage.prompt_tokens,evidence.next.cached+evidence.next.fresh);
  assert.deepEqual(readdirSync(handoff),[]);
  // Independent repetition through streaming Chat. Preserve the original
  // nonstreamed oracle and compare continuation scores over identical wires.
  messages.length=1;
  const first=await chat(true,true);
  const markers=readdirSync(handoff).filter(name=>name.startsWith('state-')&&name.endsWith('.json'));
  assert.equal(markers.length,1);
  const saved=JSON.parse(readFileSync(join(handoff,markers[0])));
  assert.equal(markers[0],'state-'+identity(saved).split(':')[1]+'.json');
  for(const key of ['history','owner','binding','positions','bytes','cuts'])assert.deepEqual(saved[key],receipt[key]);
  for(const key of ['answer','cached','fresh','generated'])assert.equal(first[key],evidence.first[key]);
  messages.push({role:'assistant',content:first.answer},{role:'user',content:'Now convert that list to a set. Length? Digit alone.'});
  const next=await chat(false);
  for(const key of ['answer','scores','cached','fresh','generated'])assert.equal(next[key],evidence.next[key]);
  assert.deepEqual(readdirSync(handoff),[]);
  evidence.stream={first,saved,next};
  console.log(JSON.stringify(evidence,null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
