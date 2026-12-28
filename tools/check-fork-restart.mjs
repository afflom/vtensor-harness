// Real forward passes. The saved causal fork must outlive its worker.
// A comparison covers token ranks and scores, independent of text decoding.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {modelKappa} from '../src/prism/admission.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {filenames} from './probe-browser.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {product} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
const store=mkdtempSync(join(tmpdir(),'prism-branches-'));
const sdk=createTelemetry();
const signal=new AbortController().signal;
const payload=readFileSync('.local/build/sea/host.uorc.gz');
const trial={modelKappa,weights:product.root,runtime:kappa(gunzipSync(payload))};
const runtime=await unpackRuntime(payload,trial.runtime);
let sequence=0;
async function worker(test){
  const launch=createLaunch({runtime,model:filenames[0],alias:product.id,socket:'fork-'+(++sequence)+'.sock'});
  launch.args.push('--slot-save-path',store+'/');
  await runServer(launch,{signal,sdk,async onReady({send,waitIdle,workingSet}){
    async function call(route,body){
      const res=await send(route,body,signal);
      const parts=[];
      for await(const chunk of res)parts.push(chunk);
      const value=JSON.parse(Buffer.concat(parts));
      assert.equal(res.statusCode,200,JSON.stringify(value.error));
      await waitIdle();
      return value;
    }
    const [slot]=await call('/slots',null);
    const state=action=>call('/slots/'+slot.id+'?action='+action,{filename:'branch.bin'});
    async function run(last,cache_prompt=true){
      const prompt=[1,2,3,4,5,6,7,8,last];
      const result=await call('/completion',{id_slot:slot.id,prompt,cache_prompt,
        temperature:0,n_predict:1,n_probs:5,post_sampling_probs:false});
      const {cache_n:cached,prompt_n:fresh,prompt_ms:ms}=result.timings;
      assert.equal(cached+fresh,prompt.length);
      assert.equal(result.completion_probabilities[0].top_logprobs.length,5);
      const memory=workingSet();
      assert.ok(memory.workspace>0&&memory.mapped>=memory.workspace);
      const sample={cached,fresh,ms,scores:identity(result.completion_probabilities),memory};
      console.error(JSON.stringify(sample));
      return sample;
    }
    await test(run,state);
  }});
}
try{
  await worker(async(run,state)=>{
    trial.original=await run(9);
    trial.divergent=await run(10);
    trial.save=await state('save');
    console.error(JSON.stringify(trial.save));
    assert.ok(trial.save.branches>0&&trial.save.branch_bytes>0);
    trial.live=await run(11);
  });
  await worker(async(run,state)=>{
    trial.restore=await state('restore');
    console.error(JSON.stringify(trial.restore));
    assert.equal(trial.restore.branches,trial.save.branches);
    assert.equal(trial.restore.branch_bytes,trial.save.branch_bytes);
    assert.equal(trial.restore.n_read,trial.save.n_written);
    trial.resumed=await run(11);
    trial.control=await run(11,false);
    assert.ok(trial.live.cached>0);
    assert.equal(trial.resumed.cached,trial.live.cached);
    assert.equal(trial.control.cached,0);
    assert.equal(trial.resumed.scores,trial.live.scores);
    assert.equal(trial.resumed.scores,trial.control.scores);
  });
  console.log(JSON.stringify(trial,null,2));
}finally{
  await sdk.shutdown();
  rmSync(runtime,{recursive:true,force:true});
  rmSync(store,{recursive:true,force:true});
}
