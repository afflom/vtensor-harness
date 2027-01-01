// Reuse both cross-release and streaming continuity trials.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const url=new URL('../borrow/upgrade.mjs',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==url.href)return result;
  const text=Buffer.from(result.source).toString();
  const key="'prism/dependencies'";
  assert.equal(text.split(key).length,2);
  return {...result,source:text.replace(key,"'prism/borrow'")};
}});
try{await import(url);}finally{hook.deregister();}
