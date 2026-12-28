// Exercise the native provider's save and restore protocol on a synthetic
// conversation. Never expose slot management through the public HTTP API.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {filenames} from './probe-browser.mjs';
import {prepareChat,product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';

const binary=resolve('.local',product.id);
const report=JSON.parse(execFileSync(binary,['--verify'],{encoding:'utf8',stdio:['ignore','pipe','inherit']}));
assert.equal(report.modelKappa,modelKappa);
assert.equal(report.weights,product.root);
const bundle=readFileSync('.local/build/sea/host.uorc.gz');
const sdk=createTelemetry(),signal=new AbortController().signal;
const store=mkdtempSync(join(tmpdir(),'prism-conversation.'));
const artifacts=()=>readdirSync(store).sort().map(name=>[name,kappa(readFileSync(join(store,name)))]);
async function worker(task){
  const runtime=await unpackRuntime(bundle,report.runtime);
  try{
    const config=createLaunch({runtime,model:filenames[0],alias:product.id});
    config.args.push('--slot-save-path',store+'/');
    await runServer(config,{signal,sdk,onReady:async({send,waitIdle,signal})=>{
      async function call(path,body){
        const reply=await send(path,body,signal),parts=[];
        for await(const part of reply)parts.push(part);
        const result=JSON.parse(Buffer.concat(parts));
        assert.equal(reply.statusCode,200,JSON.stringify(result.error));
        await waitIdle();
        return result;
      }
      const slots=await call('/slots',null);
      assert.equal(slots.length,1);
      const slot=slots[0].id;
      const chat=async messages=>{
        const request={model:product.id,id_slot:slot,messages,temperature:0,cache_prompt:true,logprobs:true,top_logprobs:1};
        prepareChat(request);
        const result=await call('/v1/chat/completions',request);
        const [choice]=result.choices;
        assert.equal(choice.finish_reason,'stop');
        assert.ok(choice.logprobs.content.length);
        const {cache_n,prompt_n,predicted_n,prompt_ms,predicted_ms}=result.timings;
        const sample={answer:choice.message.content,scores:identity(choice.logprobs.content),
          cached:cache_n,fresh:prompt_n,generated:predicted_n,promptMs:prompt_ms,generationMs:predicted_ms};
        console.error('chat',JSON.stringify(sample));
        return sample;
      };
      await task(chat,action=>call('/slots/'+slot+'?action='+action,{filename:'continuation.bin'}));
    }});
  }finally{rmSync(runtime,{recursive:true,force:true});}
}
const messages=[{role:'user',content:'Python, what is len([4,4,6,9])? Reply with the digit alone.'}];
const followup='Now convert that list to a set. Length? Digit alone.';
const receipt={modelKappa,weights:report.weights,runtime:report.runtime};
try{
  await worker(async(chat,slot)=>{
    receipt.first=await chat(messages);
    messages.push({role:'assistant',content:receipt.first.answer},{role:'user',content:followup});
    receipt.saved=await slot('save');
    console.error('saved',JSON.stringify(receipt.saved));
    receipt.files=artifacts();
    receipt.address=identity({messages:messages.slice(0,-1),files:receipt.files,runtime:receipt.runtime,weights:receipt.weights});
    receipt.control=await chat(messages);
  });
  await worker(async(chat,slot)=>{
    assert.deepEqual(artifacts(),receipt.files);
    receipt.restored=await slot('restore');
    console.error('restored',JSON.stringify(receipt.restored));
    assert.equal(receipt.restored.n_restored,receipt.saved.n_saved);
    receipt.continuation=await chat(messages);
    for(const key of ['answer','scores','cached','fresh','generated'])
      assert.equal(receipt.continuation[key],receipt.control[key],key);
    assert.ok(receipt.continuation.cached>0);
  });
  console.log(JSON.stringify(receipt,null,2));
}finally{await sdk.shutdown();rmSync(store,{recursive:true,force:true});}
