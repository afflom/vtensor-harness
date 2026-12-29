// One provider, two successive numerical workers. Only synthetic questions
// and score digests are disclosed. No installed user slot is involved.
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {handoff} from '../src/native/handoff.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {filenames} from './probe-browser.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {product,prepareChat} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import {conversations} from '../src/prism/conversation.mjs';
import {readFileSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import assert from 'node:assert/strict';

export async function check(runtime,entries,seal){
  const sdk=createTelemetry(),signal=new AbortController().signal;
  const disclose=conversations(product.root);
  const config=socket=>createLaunch({runtime,model:filenames[0],alias:product.id,socket});
  const root=config('primary.sock'),child=config('temporary.sock');
  const provider=await handoff(root,entries,undefined,sdk,{});
  const temporary=provider.attach(child);
  const result={modelKappa,weights:product.root,runtime:seal};
  const messages=[{role:'user',content:'Python, what is len([4,4,6,9])? Reply with the digit alone.'}];
  async function run(backend,transfer){
    const body={model:product.id,messages:structuredClone(messages),temperature:0,logprobs:true,top_logprobs:1};
    prepareChat(body);
    let graphs=0;
    const mark=()=>graphs++;
    backend.graphs.addEventListener('complete',mark);
    const begin=performance.now();
    const retain=await transfer.begin(body,disclose(body,'synthetic'));
    const resolvedMs=performance.now()-begin;
    const upstream=await backend.send('/v1/chat/completions',body,signal);
    const parts=[];
    for await(const chunk of upstream)parts.push(chunk);
    const reply=JSON.parse(Buffer.concat(parts));
    assert.equal(upstream.statusCode,200,JSON.stringify(reply.error));
    await backend.waitIdle();
    backend.graphs.removeEventListener('complete',mark);
    assert.ok(graphs>0);
    const [choice]=reply.choices;
    assert.equal(choice.finish_reason,'stop');
    retain();
    const {cache_n:cached,prompt_n:fresh,predicted_n:generated}=reply.timings;
    const sample={answer:choice.message.content,scores:identity(choice.logprobs.content),
      cached,fresh,generated,graphs,resolvedMs,elapsedMs:performance.now()-begin};
    console.error(JSON.stringify(sample));
    return sample;
  }
  try{
    await runServer(child,{sdk,signal,async onReady(worker){
      await temporary.bind(worker);
      result.first=await run(worker,temporary);
      assert.equal(result.first.answer.trim(),'4');
      await temporary.park();
    }});
    await runServer(root,{sdk,signal,async onReady(primary){
      await provider.bind(primary);
      messages.push({role:'assistant',content:result.first.answer},
        {role:'user',content:'Now convert that list to a set. Length? Digit alone.'});
      result.next=await run(primary,provider);
      assert.equal(result.next.answer.trim(),'3');
      assert.ok(result.next.cached>0);
      await provider.close(false);
    }});
    result.transfers=(await sdk.snapshot()).spans.filter(s=>s.name.startsWith('prism.continuation.'))
      .map(({name,attributes})=>({name,positions:attributes['vtensor.continuation.positions'],
        bytes:attributes['vtensor.continuation.bytes']}));
    const [published,restored]=result.transfers;
    assert.equal(result.next.cached,published.positions);
    assert.equal(restored.bytes,published.bytes);
    console.log(JSON.stringify(result,null,2));
  }finally{await sdk.shutdown();}
}
if(import.meta.main){
  const asset=readFileSync('.local/build/sea/host.uorc.gz');
  const seal=kappa(gunzipSync(asset));
  let entries;
  const runtime=await unpackRuntime(asset,seal,manifest=>{entries=manifest;});
  try{await check(runtime,entries,seal);}
  finally{rmSync(runtime,{recursive:true,force:true});}
}
