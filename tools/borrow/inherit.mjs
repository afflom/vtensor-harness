// Instantiate the verified application, read-sharing and restart checks for a
// numerical successor. Isolate the generated modules from historical replay.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import '../dependencies/verify.mjs';
const url=layer=>new URL('../'+layer+'/verify.mjs?borrow',import.meta.url).href;
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(![url('dependencies'),url('witness')].includes(path))return result;
  let source=Buffer.from(result.source).toString();
  function bind(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(path===url('dependencies')){
    bind('verify.mjs?dependencies','verify.mjs?borrow');
    bind('verify.mjs?live-input','verify.mjs?borrow');
    bind('from \'../rows/verify.mjs\';','from \'../dependencies/verify.mjs\';');
    bind('"const parent=\\\'prism/rows\\\';"','"const parent=\\\'prism/dependencies\\\';"');
  }else{
    bind('runtime.native.verifier=expected;',`runtime.native.verifier=expected;
  backend(file,build,spec.facets.desiredState,validation.prismModel);`);
    source="import {backend} from '../borrow/provider.mjs';\n"+source;
    // Repeat the word checks on this artifact. Wall times are observations.
    bind("assert.deepEqual(read(dir,'contractions').checks,read(parent,'contractions').checks);",
      `const law=dir=>read(dir,'contractions').checks.map(({wallNs,...rest})=>rest);
  assert.deepEqual(law(dir),law(parent));`);
  }
  return {...result,source};
}});
export const {plan}=await import(url('dependencies')).finally(()=>hook.deregister());
