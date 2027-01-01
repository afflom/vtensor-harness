// Reuse the paired browser driver. Measure transfer time inside loader
// time, inside readiness, without changing the observation during inference.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const prior=new URL('../pins/trial.mjs',import.meta.url);
const probe=new URL('../probe-browser.mjs?indexed',import.meta.url);
registerHooks({
  resolve(name,ctx,next){
    if(ctx.parentURL===prior.href&&name==='./site.mjs')return next(new URL('./site.mjs',import.meta.url).href,ctx);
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
      edit("import {fields} from './telemetry.mjs';", "import {fields as existing} from './telemetry.mjs';import {fields as extra} from '../ready/lower.mjs';const fields={...existing,...extra};");
      edit("import {baseline as release} from './control.mjs';","import release from '../../prism/loader/lifecycle.json' with {type:'json'};");
    }else{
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
await mirror(resolve(process.argv[3]));
