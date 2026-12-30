// Numerical experiment with the released provider. Price the disclosed input
// using GGML's allocator. The two executing workers keep their normal logical
// batch and full context. Only the byte grant crosses into the scheduler.
import {execFileSync} from 'node:child_process';
import {readFileSync as read} from 'node:fs';
import {rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createLaunch,runServer,extensions} from '../src/host/llama-server.mjs';
import {capacity,quote} from '../src/host/capacity.mjs';
import {sequences} from '../src/native/sequences.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {identity} from '../src/prism/intent.mjs';
import {product} from '../src/prism/qwen.mjs';
import {filenames} from './probe-browser.mjs';
import release from '../prism/verification.json' with {type:'json'};

import {requests,requestBody} from './workspace/fixture.mjs';

const binary='.local/prism';
assert.equal(createHash('sha256').update(read(binary)).digest('hex'),release.executableSha256);
const verified=JSON.parse(execFileSync(binary,['--verify'],{stdio:['ignore','pipe','inherit']}));
assert.equal(verified.modelKappa,modelKappa);
assert.equal(verified.weights,product.root);
const runtime=await unpackRuntime(read('.local/build/sea/host.uorc.gz'),verified.runtime);
const launch={runtime,model:filenames[0],alias:product.id};
const sdk=createTelemetry(),signal=new AbortController().signal;
const plans=[],activity=new Map();
const trace={...sdk,providerActivity(delta,activation){
  sdk.providerActivity(delta,activation);
  const totals=activity.get(activation)??{};
  for(const [key,n] of Object.entries(delta))totals[key]=(totals[key]??0)+n;
  activity.set(activation,totals);
},providerMemory(sample,...rest){
  sdk.providerMemory(sample,...rest);
  if(sample.capacity!==undefined)plans.push(sample);
}};
try{
  const width=requests[0].prompt.length;
  const inquiry=createLaunch({...launch,socket:'inquiry.sock'});
  inquiry.args.push('--batch-size',String(width));
  const start=performance.now();
  await runServer(inquiry,{signal,sdk:trace,async onReady({info}){
    assert.equal(info.meta.n_ctx,product.context);
    assert.equal(plans.length,1);
  }});
  const inquiryMs=performance.now()-start;
  const grant=plans[0].graph;
  assert(Number.isSafeInteger(grant)&&grant>0);
  const config=createLaunch(launch);
  config.env.PRISM_GRAPH_BYTES=String(grant);
  await runServer(config,{signal,sdk:trace,async onReady(primary){
    const host=capacity(),initial=primary.workingSet();
    assert.equal(primary.info.meta.n_ctx,product.context);
    assert.equal(plans.length,2);
    assert.equal(plans[1].graph,grant);
    const peer=quote(host,()=>initial,new Set());
    console.error('workspace',JSON.stringify({width,grant,peer,host,initial}));
    assert(peer,'No room for another sequence');
    const pool=sequences(primary,extensions(primary,launch,trace));
    const snapshots=[];
    const opened=performance.now();
    async function run({prompt,native}){
      const lease=await pool.acquire(signal);
      const {backend,scope}=lease.state;
      let success=false;
      const graphs=[];
      const record=({detail})=>graphs.push(detail);
      try{
        const states=pool.status().sequences.map(s=>s.workers);
        assert(states.reduce((total,n)=>total+n,0)<=primary.activation.workers);
        snapshots.push(states);
        assert.equal(backend.info.meta.n_ctx,product.context);
        scope.step('open');scope.step('dispatch');
        backend.graphs.addEventListener('complete',record);

        const body=requestBody({prompt,native});
        const response=await backend.send('/completion',body,signal);
        const buffers=[];
        for await(const b of response)buffers.push(b);
        const deliveredMs=performance.now()-opened;
        assert.equal(response.statusCode,200);
        const {completion_probabilities,timings}=JSON.parse(Buffer.concat(buffers));
        const scores=completion_probabilities.map(row=>[row.id,row.top_logprobs.map(t=>[t.id,t.logprob])]);
        assert.deepEqual(scores,native);
        assert.equal(timings.cache_n,0);
        assert.equal(timings.prompt_n,prompt.length);

        const result={input:identity(body),scores,timings,deliveredMs,graphs,activation:backend.activation,
          memory:backend.workingSet()};
        success=true;
        console.error('delivered',prompt.length,deliveredMs);
        return result;
      }finally{
        backend.graphs.removeEventListener('complete',record);
        try{await lease.finish(success?'ok':'error');}finally{await lease.release();}
      }
    }
    const rows=await Promise.allSettled(requests.map(run));
    for(const row of rows)if(row.status==='rejected')throw row.reason;
    await pool.join();
    assert(!pool.busy&&!pool.queued);
    assert(snapshots.some(s=>s.length===requests.length&&s.every(w=>w>0)),'No concurrent workers');
    const elapsedMs=performance.now()-opened;
    const results=rows.map(({value:{activation,...result}})=>{
      assert(result.graphs.length&&activity.has(activation));
      result.activity=activity.get(activation);
      activity.delete(activation);
      return result;
    });
    console.log(JSON.stringify({modelKappa,weights:product.root,runtime:verified.runtime,context:product.context,
      width,inquiryMs,grant,plans,host,initial,peer,snapshots,elapsedMs,results},null,2));
  }});
}finally{
  await sdk.shutdown();
  await rm(runtime,{recursive:true,force:true});
}
