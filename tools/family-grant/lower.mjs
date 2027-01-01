import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';

const url=new URL('../settle/lower.mjs?family-grant',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const base=await import(url).finally(()=>hook.deregister());
import {relation,predicate} from '../../prism/obligations/family-grant.mjs';
import {derive as inherited} from '../proof-grant/lower.mjs';
import {admit,related,family,manifest} from './views.mjs';
const additions={
  'vtensor.operand.grant_batches':'grantBatches',
  'vtensor.operand.related_grants':'relatedGrants',
  'vtensor.operand.first_selections':'firstSelections'
};
export const fields={...base.fields,...additions},extra={...base.extra,...additions};
export const {dispatch,laneProgram}=base;
export function derive(emission){
  const {domain,independent,options}=inherited(emission);
  return {domain,independent,options,grant:relation(),predicate:predicate()};
}
export function page(source){
  const change=(key,value)=>{source=replace(source,key,value);};
  change('const pending=resolve(authority,offsets,stride,true);',
    'const pending=offsets&&resolve(authority,offsets,stride,true);');
  change('return {open,accept};',`function disclose(root,name,blob,offsets,stride,spans){
    const members=(${family})(root,spans,opened,${predicate()},${related});
    const first=open(root,name,blob,offsets,stride);
    const frames=members.map((t,i)=>{
      const frame=i?open(t,name,blob,undefined,t.stride).frame:first.frame;
      frame.stride=t.stride;frame.buffer=frame.table.buffer;
      return frame;
    });
    first.pending.handles=frames.length;
    first.frame.binding=address((${manifest})(name,offsets,frames));
    return {...first,frames};
  }
  return {disclose,accept};`);
  change('dictionaries.open(tensor,name,blob,offsets,stride)',
    'dictionaries.disclose(tensor,name,blob,offsets,stride,await indices.get(pages)(blob))');
  change('return issued.frame;', 'return issued.frames;');
  change('local.expertHandles += Number(pendingViews.first);','local.expertHandles += pendingViews.handles??0;');
  change('after.dictionarySelections!==after.dictionaryTransfers+after.dictionaryReuses||',
    'after.dictionaryTransfers!==after.grantBatches+after.relatedGrants||after.dictionarySelections!==after.firstSelections+after.dictionaryReuses||');
  return source;
}
function lower(name,source){
  source=base.lower(name,source);
  if(name==='resolve.mjs'){
    source=replace(source,'dictionaryBytes:0',Object.values(additions).map(k=>k+':0').join(',')+',dictionaryBytes:0');
    source=replace(source,'if(!first)stats.dictionaryReuses++;',
      'if(first)stats.firstSelections++;else stats.dictionaryReuses++;');
  }
  if(name!=='gather.mjs')return source;
  const start=source.indexOf('        if(first){generation=catalog.open(');
  const end=source.indexOf('projection:response.projection};',start);
  assert(start>0&&end>start);
  return replace(source,source.slice(start,end+'projection:response.projection};'.length),`
        if(first){
          (${admit})(response,name,missing,base,stride,address,${manifest},${related});
          const {lanes,capacity,spare}=response[0];
          if(!Number.isSafeInteger(spare)||spare<0)throw Error('Invalid concurrent execution grant');
          const entries=response.map(frame=>{
            const {start:base,stride,projection,length}=frame;
            const key=address({modelKappa,name,base,stride,role});
            if(sources.has(key))throw Error('Duplicate projection grant');
            const grant=catalog.open(frame,name,base,stride);
            grant.capacity=capacity;grant.spare=spare;
            return {key,base,stride,projection,units:length/stride,grant};
          });
          team.admit(lanes);
          for(const {key,base,stride,projection,units,grant} of entries){
            const prior=tensors.get(key)??new Map();
            bind(key,projection,prior,base,stride,units);
            tensors.set(key,prior);
            sources.set(key,grant);
          }
          catalog.stats.grantBatches++;
          catalog.stats.relatedGrants+=entries.length-1;
          generation=sources.get(tensor);
        }
        response=catalog.select(generation,missing,name,stride,!generation.selected);
        generation.selected=true;`);
}
export const prelude=format=>base.parent.bundle(format,{
  lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }
});
