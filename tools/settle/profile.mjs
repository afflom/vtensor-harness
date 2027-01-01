// Reuse the owner-clock probe unchanged on both sides of dispatch. Grant
// issue now includes any slice needed by an owner without a delegated lane.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const base=new URL('../critical/profile.mjs',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==base.href)return result;
  let source=Buffer.from(result.source).toString();
  for(const [key,value] of [
    ["from './clock.mjs'","from '../settle/clock.mjs'"],
    ["from '../critical/clock.mjs'","from '../settle/clock.mjs'"],
    ['if(url!==base.href)',"if(url!==base.href&&url!==base.href+'?dispatch')"],
    ["'../joins/lower.mjs':'./lower.mjs'","'../joins/lower.mjs':'../settle/lower.mjs'"]
  ]){
    assert.equal(source.split(key).length,2);
    source=source.replace(key,value);
  }
  return {...result,source};
}});
try{await import(base);}finally{hook.deregister();}
