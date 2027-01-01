// Reuse the paired browser driver. Measure transfer time inside loader
// time, inside readiness, without changing the observation during inference.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
export async function trial(base,lead=process.argv[3]){
  const workload=process.argv[4];
  assert(['generation','prefill'].includes(workload));
  const generation=workload==='generation';
  const prior=new URL('../pins/trial.mjs',import.meta.url);
  const probe=new URL('../probe-browser.mjs?indexed',import.meta.url);
  registerHooks({
    resolve(name,ctx,next){
      if(ctx.parentURL===prior.href&&name==='./site.mjs')return next(new URL('./site.mjs',base).href,ctx);
      return next(name,ctx);
    },
    load(url,ctx,next){
      const r=next(url,ctx);
      if(url!==prior.href&&url!==probe.href)return r;
      let s=Buffer.from(r.source).toString();
      function edit(key,value){
        assert.equal(s.split(key).length,2,key);
        s=s.replace(key,()=>value);
      }
      if(url===prior.href){
        edit("import {fields} from './telemetry.mjs';", `import {fields as existing} from './telemetry.mjs';import {fields as extra} from '${new URL('./lower.mjs',base).href}';const fields={...existing,...extra};`);
        edit("import {baseline as release} from './control.mjs';","import release from '../../prism/joins/lifecycle.json' with {type:'json'};");
        if(generation){
          edit('const {vector,coding:{prompt:tokens,native}}=reference;',`const {vector,coding:{prompt:tokens},control:fixture}=reference;
const native=release.runs.trial.scores;`);
          edit('build,artifact,vector,tokens,trace','build,artifact,vector,trial:fixture.vector,tokens,trace');
          edit('release.runs.prefill.usage','release.runs.trial.usage');
        }
        edit('rowProofReads,scores','rowProofReads,scores,runtimePeakBytes:receipt.costs.runtimePeakBytes,waitMicros:receipt.costs.waitMicros');
      }else{
        if(generation)edit('prefill: await run({ prompt: tokens, cache_prompt: false }), activation','prefill: await run(trial), activation');
        const start='await w.loadModel(weights, { ...options, readWeight: reader.send });';
        edit(start,`const began=performance.now();
        ${start}
        traffic.loadMs=performance.now()-began;
        const {identifyMicros,addressHits,sourceRuns}=reader.stats();
        Object.assign(traffic,{identifyMicros,addressHits,sourceRuns});`);
      }
      return {...r,source:s};
    }
  });
  const {mirror}=await import(prior);
  await mirror(resolve(lead));
}
if(import.meta.main)await trial(import.meta.url);
