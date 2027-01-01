import {bind} from "../residual/bind.mjs";
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const {hook,resolved}=bind();
const probe=new URL('../linear-use/probe.mjs',import.meta.url);
const meter=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==probe.href)return result;
  return {...result,source:replace(Buffer.from(result.source).toString(),
    '../linear-use/meter.mjs','../column-fibres/lower.mjs')};
}});
try{
  await import('../linear-use/probe.mjs');
  assert(resolved.has(new URL('../interleave/trial.mjs',import.meta.url).href));
}finally{meter.deregister();hook.deregister();}
