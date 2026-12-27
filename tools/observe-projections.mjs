// Compare competing allocations at graph joins in private Linux processes.
// The pressure arm is the independently pinned laboratory provider, with
// its recorded grant. Never change the packaged provider or service.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {unpackRuntime} from '../src/native/bundle.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {createLaunch,runServer} from '../src/host/llama-server.mjs';
import {filenames} from './probe-browser.mjs';
import comparison from '../prism/package-comparison.json' with {type:'json'};
import pressure from '../prism/leaf-pressure.json' with {type:'json'};
import {outputPlan} from '../src/prism/context.mjs';
import {product,prepareChat} from '../src/prism/qwen.mjs';

const [control,lab]=process.argv.slice(2);
const {request}=comparison;
// Apply the public API's coding prompt and progress policy before calling
// its private worker. A raw user-only prompt would have a different route.
const wire=structuredClone(request);
prepareChat(wire);
wire.return_progress??=true;
wire.max_tokens=outputPlan(wire,product.context).maxTokens;
const info=JSON.parse(execFileSync(resolve('.local',product.id),['--verify'],{encoding:'utf8'}));
assert.equal(info.weights,comparison.weights);
assert.equal(info.modelKappa,comparison.trials.find(t=>t.arm==='candidate').modelKappa);
const pack=readFileSync('.local/build/sea/host.uorc.gz');
const trials=[];
function childMeter(){
  const children=readFileSync('/proc/self/task/'+process.pid+'/children','utf8').trim().split(/\s+/);
  const [id,...others]=children.filter(id=>readFileSync('/proc/'+id+'/comm','utf8').trim()==='llama-server');
  assert.ok(id && !others.length);
  const proc=file=>readFileSync('/proc/'+id+'/'+file,'utf8');
  return ()=>{
    const status=proc('status');
    const memory=key=>Number(status.match(new RegExp('^'+key+':\\s+(\\d+) kB$','m'))[1])*1024;
    return {anon:memory('RssAnon'),file:memory('RssFile'),swap:memory('VmSwap'),
      read:Number(proc('io').match(/^read_bytes: (\d+)$/m)[1]),
      major:Number(proc('stat').split(' ')[11])};
  };
}
for (const arm of ['control','candidate','pressure']) {
  const runtime=await unpackRuntime(pack,info.runtime);
  const sdk=createTelemetry();
  try {
    const config=createLaunch({runtime,model:filenames[0],alias:product.id});
    if(arm!=='candidate') {
      config.env.GGML_BACKEND_PATH=resolve(arm==='control'?control:lab);
      if(arm==='pressure') config.env.TRIAL_GRANT_BYTES=String(pressure.grantBytes);
    }
    const backend=kappa(readFileSync(config.env.GGML_BACKEND_PATH));
    if(arm!=='candidate')
      assert.equal(backend,pressure.trials.find(t=>t.arm===(arm==='control'?'control':'leaves')).backend);
    const graphs=[];
    let measure, ranks, previousHits=0;
    await runServer(config,{
      signal:new AbortController().signal,
      sdk:{...sdk,
        providerLeaves(row,activation){
          sdk.providerLeaves(row,activation);
          ranks={hits:row.counts.hits,live:row.memory.liveBytes,grant:row.memory.grantBytes};
        },
        providerCosts(row,activation){
          if(row.projections!==undefined){
            assert.equal(arm,'pressure');
            ranks={hits:row.hits-previousHits,grant:row.grantBytes,live:null};
            previousHits=row.hits;
            return;
          }
          sdk.providerCosts(row,activation);
          if(row.work && measure) {
            graphs.push({...measure(),routed:row.work.routed,ranks});
            ranks=undefined;
          }
        }},
      async onReady({send,signal,waitIdle}){
        measure=childMeter();
        const start=measure();
        const begin=performance.now();
        const res=await send('/v1/chat/completions',wire,signal);
        assert.equal(res.statusCode,200);
        let text='',done=false,firstMs,timings;
        const scores=[];
        for await(const line of createInterface({input:res})){
          if(!line.startsWith('data: ')) continue;
          if(line==='data: [DONE]'){done=true;continue;}
          const frame=JSON.parse(line.slice(6));
          if(frame.timings) timings=frame.timings;
          const c=frame.choices[0];
          if(c?.delta?.content?.trim()) firstMs??=performance.now()-begin;
          text+=c?.delta?.content??'';
          scores.push(...(c?.logprobs?.content??[]));
        }
        const totalMs=performance.now()-begin;
        await waitIdle();
        assert.ok(done&&firstMs>0);
        assert.equal(timings.prompt_n,comparison.trials[0].metrics.promptTokens);
        assert.equal(timings.cache_n,0);
        const scoreKappa=kappa(Buffer.from(JSON.stringify(scores)));
        assert.equal(text,comparison.trials[0].text);
        assert.equal(scoreKappa,comparison.trials[0].scoreKappa);
        assert.equal(graphs.length,comparison.trials[0].metrics.outputTokens);
        const trial={arm,backend,firstMs,totalMs,scoreKappa,start,graphs};
        trials.push(trial);
        console.error(arm,firstMs,totalMs,graphs.at(-1));
      },
    });
  } finally {
    await sdk.shutdown();
    await rm(runtime,{recursive:true,force:true});
  }
}
console.log(JSON.stringify({modelKappa:info.modelKappa,weights:info.weights,request,trials},null,2));
