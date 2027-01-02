// Extend the existing isolated WASM meter. Both row programs keep the
// original instruction charges. Widening products have independent units.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';

const root=new URL('../packed-order/',import.meta.url);
const agent=new URL('observe.mjs?scale',root);
const meter=new URL('meter.mjs?scale',root);
let bound=false;
const hooks=registerHooks({resolve(id,ctx,next){
  if(ctx.parentURL===agent.href&&id==='./meter.mjs')return next(meter.href,ctx);
  return next(id,ctx);
},load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==meter.href)return r;
  const check="if(op==='i32x4.dot_i16x8_s')";
  let source=replace(Buffer.from(r.source).toString(),check,
    "if(op==='i16x8.mul')return {field:'wordMul',amount:1};\n  "+check);
  source=replace(source,"return add(prefix+'_'+field,1)",
    "return (op==='v128.load8x8_s'?add('signedLoad',1):'')+add(prefix+'_'+field,1)");
  bound=true;
  return {...r,source};
}});
const {observe}=await import(agent.href).finally(()=>hooks.deregister());
assert(bound);
if(import.meta.main)console.log(JSON.stringify(await observe(...process.argv.slice(2))));
