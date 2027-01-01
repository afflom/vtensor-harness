import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as direct from '../direct/definition.mjs';
import {replace} from '../ready/lower.mjs';
import {contract} from './contract.mjs';
export const program=()=>contract({transaction,port});
export {lane,ingress} from '../direct/definition.mjs';

const counters={
  'vtensor.leaf.current_jobs':'currentJobs',
  'vtensor.leaf.current_bytes':'currentBytes',
  'vtensor.leaf.mixed_descriptors':'mixedDescriptors',
  'vtensor.leaf.capacity_joins':'capacityJoins'
};
export const extra={...direct.extra,...counters},fields={...direct.fields,...counters};

// Lend a mandatory placement to a verifier only if its receipt has
// physical credit. Never buy a second placement for the same address.
export function transaction(code){
  return replace(code,'return {advance,release};',`
  function lend(key,size){
    const g=grants.get(key);
    if(!g||g.ready||pending.has(key)||!g.offer.pinned||g.offer.bytes!==size)
      throw Error('Unbound current grant');
    const target=heap().subarray(g.ptr,g.ptr+size);
    if(target.byteLength!==size||!(target.buffer instanceof SharedArrayBuffer))
      throw Error('Unbound current span');
    const signal=receipt(),control=metadata(receiptBytes);
    Object.assign(g,{signal,control,target,current:true});
    g.offer.preparing=true;
    grants.delete(key);
    pending.set(key,g);
    return g;
  }
  return {advance,release,lend};`);
}
export function port(code){
  return replace(code,'stats.concurrentProofJobs++;\n      stats.concurrentProofBytes+=target.byteLength;',
    `if(grant.current){
        stats.currentJobs++;
        stats.currentBytes+=target.byteLength;
      }else{
        stats.concurrentProofJobs++;
        stats.concurrentProofBytes+=target.byteLength;
      }`);
}
export function modules(build){
  for(const [name,lower] of [['transaction',transaction],['port',port]]){
    build.onLoad({filter:new RegExp('/tools/direct/'+name+'[.]mjs$')},({path})=>({
      contents:lower(readFileSync(path,'utf8')),loader:'js'}));
  }
}
export function residency(code){
  code=direct.residency(code);
  return "import {receiptBytes} from '../../tools/direct/shared.mjs';\n"+
    replace(code,'    advance(key,size){',`    fits(bytes){return used+bytes<=capacity;},
    lend(key,size){
      if(used+receiptBytes<=capacity)return transaction.lend(key,size);
    },
    advance(key,size){`);
}
export function owner(code){
  code=direct.owner(code);
  code=replace(code,'const stats={','const stats={'+Object.values(counters).map(k=>k+':0,').join(''));
  code=replace(code,'function prepare(key,source,pool){','function prepare(key,source,pool,current=false){');
  return replace(code,`const lane=lanes.find(l=>!l.pending);
    if(!lane)return;
    const grant=pool.advance(key,source.size);`,`let lane=lanes.find(l=>!l.pending);
    if(!lane&&(!current||lanes.length+1>=capacity))return;
    if(!lane)lane=allocate();
    const grant=current?pool.lend(key,source.size):pool.advance(key,source.size);`);
}
export function transport(code){
  code=direct.transport(code);
  const start=code.indexOf('  async function bind('),end=code.indexOf('  function match(',start);
  assert(start>0&&end>start);
  code=code.slice(0,start)+`  const schedule=frontierPlan(issued,pool,reserve,request);
  async function bind(source,spans,stride,team){
    if(!match(source,spans))await withdraw();
    return schedule.bind(spans,stride,team);
  }
`+code.slice(end);
  code=replace(code,'stats.withdrawnBytes+=item.stride;', 'if(!item.current)stats.withdrawnBytes+=item.stride;');
  code=replace(code,'if(!job)return new Uint8Array(await read(span.blob));',`if(!job){
      if(!span.read)return new Uint8Array(await read(span.blob));
      const r=await span.read;
      if('error' in r)throw r.error;
      return new Uint8Array(r.buffer);
    }`);
  code=replace(code,'if(generation!==source||job.relative', 'if((!job.current&&generation!==source)||job.relative');
  code=replace(code,'    issued.delete(key);',`    if(job.inflight)await schedule.accept(job);
    issued.delete(key);`);
  code=replace(code,'stats.joinedBytes+=stride;', 'if(!job.current)stats.joinedBytes+=stride;');
  return "import {frontierPlan} from '../leaf-join/frontier.mjs';\n"+code;
}
export function gather(code){
  code=direct.gather(code);
  code=replace(code,'await ahead.bind(generation,spans,keys,stride);',
    'const residual=await ahead.bind(generation,spans,stride,team);');
  return replace(code,'team.batch(keys.reduce((n,k)=>n+Number(!spans.get(k).proof),0))',
    'team.batch(residual)');
}
