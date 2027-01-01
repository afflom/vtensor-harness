// Instantiate the complete cross-version transfer fixture with this parent.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const url=new URL('../dependencies/parent.mjs',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  const source=Buffer.from(result.source).toString();
  const parent="'prism/rows'";
  assert.equal(source.split(parent).length,2);
  return {...result,source:source.replace(parent,"'prism/dependencies'")};
}});
process.argv.splice(2,0,'upgrade');
try{await import(url);}finally{hook.deregister();}
