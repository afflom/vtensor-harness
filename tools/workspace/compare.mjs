import {readFileSync as read,rmSync,writeFileSync} from 'node:fs';
import {requests,requestBody} from './fixture.mjs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createLaunch,runServer} from '../../src/host/llama-server.mjs';
import {capacity} from '../../src/host/capacity.mjs';
import {createTelemetry} from '../../src/telemetry.mjs';
import {unpackRuntime} from '../../src/native/bundle.mjs';
import {product} from '../../src/prism/qwen.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {filenames} from '../../tools/probe-browser.mjs';
import release from '../../prism/verification.json' with {type:'json'};
import {modelKappa} from '../../src/prism/admission.mjs';
const dir=resolve(process.argv[2]);
const json=file=>JSON.parse(read(file));
const verified=json(join(dir,'verified.json'));
const sha=file=>createHash('sha256').update(read(file)).digest('hex');
assert.equal(sha('.local/prism'),release.executableSha256);
assert.equal(verified.modelKappa,modelKappa);
assert.equal(verified.weights,product.root);
const runtime=await unpackRuntime(read('.local/build/sea/host.uorc.gz'),verified.runtime);
const sdk=createTelemetry(),signal=new AbortController().signal;
const group=read('/proc/self/cgroup','utf8').split('\n').find(x=>x.startsWith('0::/')).slice(3);
const cgroup=join('/sys/fs/cgroup',group);
function memory(){
  const get=name=>read(join(cgroup,'memory.'+name),'utf8').trim();
  const stat=new Map(get('stat').split('\n').map(l=>l.split(' ')));
  const v=n=>Number(stat.get(n));
  const clean=Math.max(0,Math.min(v('file')-v('shmem'),v('inactive_file'))-v('file_dirty')-v('file_writeback'));
  const max=Number(get('max')),used=Number(get('current'));
  return {max,used,clean,old:Math.max(0,max-used),physical:capacity().bytes,peak:Number(get('peak'))};
}
const [fixture]=requests;
const body=requestBody(fixture);
const library='libllama.so.1';
const name=arm=>join(dir,arm,library);
const results=[];
async function sample(arm){
  const before=memory(),graphs=[],plans=[];
  const config=createLaunch({runtime,model:filenames[0],alias:product.id,socket:'w'+results.length+'.sock'});
  // Resolve the same SONAME through the same loader path for both arms.
  config.env.LD_LIBRARY_PATH=join(dir,arm)+':'+config.env.LD_LIBRARY_PATH;
  const trace={...sdk,providerCosts(c,...args){sdk.providerCosts(c,...args);if(c.work)graphs.push(c)},
    providerMemory(m,...args){sdk.providerMemory(m,...args);if(m.capacity!==undefined)plans.push(m)}};
  await runServer(config,{signal,sdk:trace,async onReady({send,waitIdle,activity,workingSet,info,activation}){
    assert.equal(info.meta.n_ctx,product.context);
    assert(plans.length);
    const admitted=memory(),initial=workingSet();
    console.error('admit',arm,JSON.stringify({plans,admitted,minimum:initial.minimum}));
    const counters=activity(),start=performance.now();
    const r=await send('/completion',body,signal);
    const parts=[];
    for await(const c of r)parts.push(c);
    await waitIdle();
    const elapsedMs=performance.now()-start,io=counters();
    assert.equal(r.statusCode,200);
    const out=JSON.parse(Buffer.concat(parts));
    const scores=out.completion_probabilities.map(row=>[row.id,row.top_logprobs.map(t=>[t.id,t.logprob])]);
    assert.deepEqual(scores,fixture.native);
    assert.equal(out.timings.cache_n,0);
    assert.equal(out.timings.prompt_n,body.prompt.length);
    const row={arm,module:sha(name(arm)),input:identity(body),scores,elapsedMs,io,workers:activation.workers,
      before,admitted,plans,initial,after:memory(),workingSet:workingSet(),graphs,timings:out.timings};
    console.error('complete',arm,JSON.stringify({elapsedMs,io,graphs:graphs.length}));
    results.push(row);
    writeFileSync(join(dir,'comparison.json'),JSON.stringify({modelKappa,weights:product.root,runtime:verified.runtime,results},null,2)+'\n');
  }});
}
try{
  assert.equal(sha(name('control')),sha(join(runtime,'host-lib',library)));
  for(const arm of ['control','candidate','candidate','control'])await sample(arm);
}finally{
  await sdk.shutdown();rmSync(runtime,{recursive:true,force:true});
}
