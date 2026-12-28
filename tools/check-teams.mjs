// Compare the sealed native worker with and without competing work.
// The second client gets an independent numerical sequence, never replay.
// Use fresh inputs even on the later pass, allowing only operand reuse.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {createLaunch,runServer,extensions} from '../src/host/llama-server.mjs';
import {sequences} from '../src/native/sequences.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {address,modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';
import {filenames} from './probe-browser.mjs';

const verified=JSON.parse(execFileSync('.local/prism',['--verify'],{stdio:['ignore','pipe','inherit']}));
assert.equal(verified.modelKappa,modelKappa);
assert.equal(verified.weights,product.root);
const runtime=await unpackRuntime(readFileSync('.local/build/sea/host.uorc.gz'),verified.runtime);
const launch={runtime,model:filenames[0],alias:product.id};
const {coding}=JSON.parse(readFileSync('prism/verification.json'));
// Fixed fixtures only. Production never uses these generation limits.
const fixtures=[{prompt:coding.prompt,n_predict:5},{prompt:[0],n_predict:2}];
const sdk=createTelemetry();
const events=[],snapshots=[],start=performance.now();
const trace={...sdk,providerTeam(width,ms,activation){
  sdk.providerTeam(width,ms,activation);
  events.push({at:performance.now()-start,width,ms});
}};
const signal=new AbortController().signal;
try{
  await runServer(createLaunch(launch),{signal,sdk:trace,async onReady(primary){
    const pool=sequences(primary,extensions(primary,launch,trace));
    const maximum=primary.activation.workers;
    function observe(){
      const widths=pool.status().sequences.map(s=>s.workers);
      assert.ok(widths.reduce((a,b)=>a+b,0)<=maximum);
      snapshots.push(widths);
    }
    async function evaluate(fixture){
      const before=performance.now();
      const lease=await pool.acquire(signal);
      const {backend,scope}=lease.state;
      observe();
      scope.step('open');scope.step('dispatch');
      let completed=false;
      try{
        const body={...fixture,temperature:0,n_probs:5,cache_prompt:false,post_sampling_probs:false};
        const response=await backend.send('/completion',body,signal);
        const buffers=[];
        for await(const chunk of response)buffers.push(chunk);
        assert.equal(response.statusCode,200);
        const {content,completion_probabilities:scores,timings}=JSON.parse(Buffer.concat(buffers));
        assert.equal(timings.cache_n,0);
        assert.equal(timings.prompt_n,fixture.prompt.length);
        assert.equal(scores.length,fixture.n_predict);
        assert.ok(scores.every(item=>item.top_logprobs.length===body.n_probs));
        completed=true;
        return {input:address(body),output:address({content,scores}),timings,elapsedMs:performance.now()-before};
      }finally{
        try{await lease.finish(completed?'ok':'error');}
        finally{await lease.release();observe();}
      }
    }
    const pair=await Promise.allSettled(fixtures.map(evaluate));
    for(const item of pair)if(item.status==='rejected')throw item.reason;
    const overlap=pair.map(item=>item.value);
    assert.ok(snapshots.some(r=>r.length===fixtures.length&&r.every(w=>w>0)),
      'Provider lacked capacity for simultaneous execution');
    const isolated=[];
    for(const fixture of fixtures)isolated.push(await evaluate(fixture));
    for(const [i,row] of isolated.entries()){
      assert.equal(row.input,overlap[i].input);
      assert.equal(row.output,overlap[i].output);
    }
    await pool.join();
    assert.ok(!pool.busy&&!pool.queued);
    console.log(JSON.stringify({...verified,maximum,snapshots,events,overlap,isolated},null,2));
  }});
}finally{await sdk.shutdown();await rm(runtime,{recursive:true,force:true});}
