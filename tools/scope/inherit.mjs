// Instantiate the full released qualification with the new numerical
// edge. Each specialization is scoped to its own import, so rechecking
// older packages in the same process still uses the original proofs.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import '../borrow/verify.mjs';
import './provider.mjs';

const url=name=>new URL('../borrow/'+name+'.mjs?scope',import.meta.url).href;
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(![url('verify'),url('inherit')].includes(path))return result;
  let source=Buffer.from(result.source).toString();
  const change=(key,value)=>{
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  };
  if(path===url('verify')){
    change("from './inherit.mjs';","from './inherit.mjs?scope';");
  }else{
    source=source.replaceAll('verify.mjs?borrow','verify.mjs?scope');
    change("import '../dependencies/verify.mjs';","import '../borrow/verify.mjs';");
    change('../dependencies/verify.mjs','../borrow/verify.mjs');
    change('prism/dependencies','prism/borrow');
    change('../borrow/provider.mjs','../scope/provider.mjs');
    change('backend(file,build,spec.facets.desiredState,validation.prismModel);',
      "backend(file,build,spec.facets.desiredState,validation.prismModel,read(dir,'index'));");
  }
  return {...result,source};
}});
export const {plan}=await import(url('verify')).finally(()=>hook.deregister());
