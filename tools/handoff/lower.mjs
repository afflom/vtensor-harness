// Specialize the two ends of the same private port before bundling.
// The incoming transport, grant accounting, descriptor and SIMD verifier
// all come from the admitted worker.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {fields as prior} from '../joins/lower.mjs';
import {extra,compile,lowerOwner,lowerLane} from './definition.mjs';
export {extra};
export const fields={...prior,...extra};

const parent=new URL('../joins/lower.mjs?handoff',import.meta.url);
const ready=new URL('../ready/lower.mjs?handoff',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==parent.href&&url!==ready.href)return result;
  let source=Buffer.from(result.source).toString();
  if(url===parent.href){
    source=replace(source,"from '../ready/lower.mjs'","from '../ready/lower.mjs?handoff'");
    source=replace(source,'function prelude(format,choices=relations()){','function prelude(format,choices=relations(),port){');
    source=replace(source,'return original(format,{','return original(format,{port,');
  }
  else{
    source=replace(source,'function specialize(name,text){','export function specialize(name,text){');
    source=replace(source,"specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8'))",
      "extend.port.lane(specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8')))");
    source=replace(source,'if(extend)contents=extend.lower(name,contents);',
      "if(extend)contents=extend.lower(name,contents);if(name==='lanes.mjs')contents=extend.port.owner(contents);");
  }
  return {...result,source};
}});
const {prelude:parentBundle}=await import(parent).finally(()=>hook.deregister());
const {specialize}=await import(ready);
const original=name=>specialize(name,readFileSync('tools/pins/'+name,'utf8'));
export const lane=original('lane.mjs'),owner=original('lanes.mjs');
export const plan=compile(lane,owner);
export const lowered={lane:lowerLane(lane),owner:lowerOwner(owner)};
export const bundle=(format,port)=>parentBundle(format,undefined,port);
export const prelude=format=>bundle(format,{lane:lowerLane,owner:lowerOwner});
