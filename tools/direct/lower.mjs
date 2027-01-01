// Expose the existing joins and ready specialization passes, then bind
// both sides of the write through the same compiler before bundling.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {lowerTransport} from '../joins/lower.mjs';
import {relations} from '../joins/relations.mjs';
import * as definition from './definition.mjs';
export {extra,fields} from './definition.mjs';

const parent=new URL('../joins/lower.mjs?direct',import.meta.url);
const ready=new URL('../ready/lower.mjs?direct',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==parent.href&&url!==ready.href)return result;
  let source=Buffer.from(result.source).toString();
  if(url===parent.href)source=replace(source,'return original(format,{','return ((_,pass)=>pass)(format,{');
  else{
    source=replace(source,'function specialize(name,text){','export function specialize(name,text){');
    source=replace(source,"specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8'))",
      "extend.lane(specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8')))");
  }
  return {...result,source};
}});
const {prelude:bundle,specialize}=await import(ready);
const pass=(await import(parent).finally(()=>hook.deregister())).prelude();
const original=name=>specialize(name,readFileSync('tools/pins/'+name,'utf8'));
export const lane=definition.lane(original('lane.mjs'));
export const owner=definition.owner(pass.lower('lanes.mjs',original('lanes.mjs')));
export const plan=definition.program();
export const transport=definition.transport(lowerTransport(readFileSync('tools/ready/transport.mjs','utf8'),relations()));
export const ingress=definition.ingress(readFileSync('tools/pins/ingress.mjs','utf8'));
export function prelude(format){
  const projections=new Map([['residency.mjs',definition.residency],['lanes.mjs',definition.owner],['gather.mjs',definition.gather]]);
  return bundle(format,{
    lane:definition.lane,
    modules(b){
      b.onLoad({filter:/\/tools\/pins\/ingress\.mjs$/},()=>({contents:ingress,loader:'js'}));
      b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transport,loader:'js'}));
    },
    lower(name,input){
      const code=pass.lower(name,input);
      return projections.has(name)?projections.get(name)(code):code;
    }
  });
}
