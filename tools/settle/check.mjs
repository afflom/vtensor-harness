import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const base=new URL('../critical/check.mjs?settle',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==base.href)return result;
  return {...result,source:replace(Buffer.from(result.source).toString().replace("from './clock.mjs'","from '../settle/clock.mjs'"),
    'tools/critical/profile.mjs','tools/settle/profile.mjs')};
}});
export const {checkPhases}=await import(base).finally(()=>hook.deregister());
