// Run the existing fresh worker experiment in both orders. Only startup
// changes. The renderer, reader, numerical worker and inputs stay fixed.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const prior=new URL('../pins/trial.mjs',import.meta.url);
registerHooks({
  resolve(name,ctx,next){
    if(ctx.parentURL===prior.href&&name==='./site.mjs')return next(new URL('./site.mjs',import.meta.url).href,ctx);
    return next(name,ctx);
  },
  load(url,ctx,next){
    const result=next(url,ctx);
    if(url!==prior.href)return result;
    const text=Buffer.from(result.source).toString();
    const key="import {baseline as release} from './control.mjs';";
    assert.equal(text.split(key).length,2);
    return {...result,source:text.replace(key,"import release from '../../prism/interleave/lifecycle.json' with {type:'json'};")};
  }
});
const {mirror}=await import(prior);
const {resolve}=await import('node:path');
await mirror(resolve(process.argv[3]));
