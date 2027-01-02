// Bind the aggregate completion observer to this meter's field names.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const observer=new URL('../occupied/probe.mjs',import.meta.url);
let installed=false;
const hook=registerHooks({resolve(specifier,ctx,next){
  if(ctx.parentURL===observer.href&&specifier==='./meter.mjs'){
    installed=true;
    return next(new URL('./meter.mjs',import.meta.url).href,ctx);
  }
  return next(specifier,ctx);
}});
await import(observer).finally(()=>hook.deregister());
assert(installed);
