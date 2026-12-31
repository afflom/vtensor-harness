// Keep the same independent disclosures and all score checks. Only the
// submission permutation and the two admitted host modules change.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const measure=new URL('../chain/measure.mjs',import.meta.url);
const hook=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===measure.href){
      if(specifier==='../prefix/site.mjs')return next(new URL('../chain/site.mjs',import.meta.url).href,context);
      if(specifier==='./site.mjs')return next(new URL('./site.mjs',import.meta.url).href,context);
    }
    return next(specifier,context);
  },
  load(url,context,next){
    const result=next(url,context);
    if(url!==measure.href)return result;
    const source=Buffer.from(result.source).toString();
    const anchor="  replace('trial:{concurrent";
    assert.equal(source.split(anchor).length,2);
    return {...result,source:source.replace(anchor,()=>
      `  replace('const names=Object.keys(inputs);','const names=[...Object.keys(inputs).slice(1),"cold"];');\n`+anchor)};
  }
});
try{await import(measure);}finally{hook.deregister();}
