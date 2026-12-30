// Compare the sealed native worker with and without competing work.
// The second client gets an independent numerical sequence, never replay.
// Use fresh inputs even on the later pass, allowing only operand reuse.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {createLaunch,runServer,extensions} from '../src/host/llama-server.mjs';
import {capacity} from '../src/host/capacity.mjs';
import {admission,checkTeams} from './workspace/admission.mjs';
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
const plans=new Map(),activity=new Map();
const trace={...sdk,providerMemory(sample,activation){
  sdk.providerMemory(sample,activation);
  if(sample.capacity!==undefined)plans.set(activation,sample);
},providerActivity(delta,activation){
  sdk.providerActivity(delta,activation);
  const totals=activity.get(activation)??{};
  for(const [key,n] of Object.entries(delta))totals[key]=(totals[key]??0)+n;
  activity.set(activation,totals);
},providerTeam(width,ms,activation){
  sdk.providerTeam(width,ms,activation);
  events.push({at:performance.now()-start,width,ms});
}};
const signal=new AbortController().signal;
try{
  await runServer(createLaunch(launch),{signal,sdk:trace,async onReady(primary){
    const pool=sequences(primary,extensions(primary,launch,trace));
    const maximum=primary.activation.workers;
    // This trial requires simultaneous initial admission. Fail before
    // evaluating either fixture if the primary already excludes its peer.
    const host=capacity();
    host.threads=Math.min(host.threads,maximum);
    const workspace=admission(host,primary.workingSet(),plans.get(primary.activation));
    function observe(){
      const widths=pool.status().sequences.map(s=>s.workers);
      assert.ok(widths.reduce((a,b)=>a+b,0)<=maximum);
      snapshots.push(widths);
    }
    async function evaluate(fixture){
      const before=performance.now();
      const lease=await pool.acquire(signal);
      const {backend,scope}=lease.state;
      const row={graphs:0};
      const record=()=>row.graphs++;
      let completed=false;
      try{
        observe();
        scope.step('open');scope.step('dispatch');
        backend.graphs.addEventListener('complete',record);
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
        return Object.assign(row,{input:address(body),output:address({content,scores}),timings,elapsedMs:performance.now()-before});
      }finally{
        backend.graphs.removeEventListener('complete',record);
        try{await lease.finish(completed?'ok':'error');}
        finally{
          await lease.release();
          row.activity=activity.get(backend.activation);
          activity.delete(backend.activation);
          observe();
        }
      }
    }
    const pair=await Promise.allSettled(fixtures.map(evaluate));
    for(const item of pair)if(item.status==='rejected')throw item.reason;
    const overlap=pair.map(item=>item.value);
    assert.ok(snapshots.some(r=>r.length===fixtures.length&&r.every(w=>w>0)),
      'Provider lacked capacity for simultaneous execution');
    const isolated=[];
    for(const fixture of fixtures)isolated.push(await evaluate(fixture));
    await pool.join();
    assert.ok(!pool.busy&&!pool.queued);
    const trial={...verified,maximum,snapshots,events,overlap,isolated,workspace};
    checkTeams(trial);
    console.log(JSON.stringify(trial,null,2));
  }});
}finally{await sdk.shutdown();await rm(runtime,{recursive:true,force:true});}
